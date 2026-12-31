import crypto from "node:crypto";
import Usuario from "../models/Usuario.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import {
  enviarCodigoResetPassword,
  enviarCorreoResetPassword,
  getEmailProvider,
} from "../utils/mailer.js";
import { normalizarCedula } from "../utils/cedula.js";
import { getOAuthCookieOptions } from "../utils/oauthHelpers.js";

const CODE_TTL_MS = 10 * 60 * 1000; // 10 minutos
const MAX_CODE_ATTEMPTS = 5;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const hashResetCode = (email, code) =>
  crypto
    .createHmac("sha256", process.env.JWT_SECRET)
    .update(`${String(email).trim().toLowerCase()}:${String(code).trim()}`)
    .digest("hex");

const safeHexEqual = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
};

// ═══════════════════════════════════════════════════════════════════════
// FLUJO MODERNO: RESTABLECER CONTRASEÑA CON CÓDIGO DE 6 DÍGITOS POR CORREO
// ═══════════════════════════════════════════════════════════════════════

/**
 * Paso 1: Envía un código numérico de 6 dígitos al correo registrado.
 * Nunca devuelve el código en la respuesta HTTP.
 */
export const sendResetCode = async (req, res) => {
  try {
    const emailRaw = String(req.body?.email || "").trim().toLowerCase();
    if (!emailRaw || !EMAIL_REGEX.test(emailRaw)) {
      return res.status(400).json({
        success: false,
        message: "Ingresa un correo electrónico válido.",
        error: "INVALID_EMAIL",
      });
    }

    if (!getEmailProvider()) {
      return res.status(503).json({
        success: false,
        message:
          "El servicio de correo aún no está configurado en el servidor. Configura Brevo o Gmail en Secrets.",
        error: "EMAIL_NOT_CONFIGURED",
      });
    }

    const usuario = await Usuario.findOne({ email: emailRaw });
    if (!usuario) {
      // Respuesta neutra para no revelar qué correos existen
      return res.status(200).json({
        success: true,
        message:
          "Si ese correo está registrado, enviamos un código de 6 dígitos válido por 10 minutos.",
      });
    }

    if (usuario.esGoogleAuth) {
      return res.status(400).json({
        success: false,
        message:
          "Esta cuenta inicia sesión con Google. No tiene una contraseña local que restablecer aquí.",
        error: "GOOGLE_AUTH_USER",
      });
    }

    if (
      usuario.eliminado ||
      !usuario.activo ||
      usuario.estado === "bloqueado"
    ) {
      return res.status(403).json({
        success: false,
        message: "Tu cuenta está bloqueada o inactiva. Contacta al administrador.",
        error: "ACCOUNT_BLOCKED",
      });
    }

    const codigo = String(crypto.randomInt(100000, 1000000));
    usuario.passwordResetCodeHash = hashResetCode(usuario.email, codigo);
    usuario.passwordResetCodeExpires = new Date(Date.now() + CODE_TTL_MS);
    usuario.passwordResetCodeAttempts = 0;
    usuario.passwordResetCodeVerified = false;
    await usuario.save();

    const result = await enviarCodigoResetPassword(usuario, codigo);
    if (!result?.enviado) {
      usuario.passwordResetCodeHash = null;
      usuario.passwordResetCodeExpires = null;
      await usuario.save();
      return res.status(500).json({
        success: false,
        message:
          "No pudimos enviar el correo en este momento. Intenta nuevamente en unos minutos.",
        error: "EMAIL_SEND_FAILED",
      });
    }

    return res.status(200).json({
      success: true,
      message:
        "Enviamos un código de 6 dígitos a tu correo electrónico. Revisa tu bandeja de entrada o spam.",
    });
  } catch (error) {
    console.error("Error en sendResetCode:", error.message);
    return res.status(500).json({
      success: false,
      message: "Error al enviar el código de verificación.",
      error: "SERVER_ERROR",
    });
  }
};

/**
 * Paso 2: Verifica el código de 6 dígitos y emite cookie HttpOnly reset_token (10 min).
 */
export const verifyResetCode = async (req, res) => {
  try {
    const emailRaw = String(req.body?.email || "").trim().toLowerCase();
    const codigoRaw = String(req.body?.codigo || "").replace(/\D/g, "");

    if (!EMAIL_REGEX.test(emailRaw) || codigoRaw.length !== 6) {
      return res.status(400).json({
        success: false,
        message: "Ingresa un correo válido y el código de 6 dígitos.",
        error: "INVALID_INPUT",
      });
    }

    const usuario = await Usuario.findOne({ email: emailRaw });
    if (
      !usuario ||
      usuario.eliminado ||
      !usuario.activo ||
      usuario.esGoogleAuth ||
      !usuario.passwordResetCodeHash ||
      !usuario.passwordResetCodeExpires
    ) {
      return res.status(400).json({
        success: false,
        message: "El código no es válido o ya expiró. Solicita uno nuevo.",
        error: "INVALID_CODE",
      });
    }

    if (usuario.passwordResetCodeExpires.getTime() < Date.now()) {
      usuario.passwordResetCodeHash = null;
      usuario.passwordResetCodeExpires = null;
      usuario.passwordResetCodeAttempts = 0;
      usuario.passwordResetCodeVerified = false;
      await usuario.save();
      return res.status(400).json({
        success: false,
        message: "El código expiró. Solicita uno nuevo.",
        error: "CODE_EXPIRED",
      });
    }

    if ((usuario.passwordResetCodeAttempts || 0) >= MAX_CODE_ATTEMPTS) {
      usuario.passwordResetCodeHash = null;
      usuario.passwordResetCodeExpires = null;
      usuario.passwordResetCodeAttempts = 0;
      usuario.passwordResetCodeVerified = false;
      await usuario.save();
      return res.status(429).json({
        success: false,
        message:
          "Superaste el máximo de intentos permitidos. Solicita un nuevo código.",
        error: "TOO_MANY_ATTEMPTS",
      });
    }

    const esperado = usuario.passwordResetCodeHash;
    const recibido = hashResetCode(usuario.email, codigoRaw);

    if (!safeHexEqual(esperado, recibido)) {
      usuario.passwordResetCodeAttempts =
        (usuario.passwordResetCodeAttempts || 0) + 1;
      await usuario.save();
      const restantes = Math.max(
        0,
        MAX_CODE_ATTEMPTS - usuario.passwordResetCodeAttempts,
      );
      return res.status(400).json({
        success: false,
        message:
          restantes > 0
            ? `Código incorrecto. Te quedan ${restantes} intento(s).`
            : "Código incorrecto. Solicita un nuevo código.",
        error: "WRONG_CODE",
      });
    }

    const resetToken = jwt.sign(
      { id: usuario._id, type: "reset_password_otp" },
      process.env.JWT_SECRET,
      { expiresIn: "10m" },
    );

    usuario.passwordResetCodeVerified = true;
    usuario.passwordResetTokenAt = new Date();
    await usuario.save();

    res.cookie("reset_token", resetToken, {
      ...getOAuthCookieOptions(req, "/api/auth"),
      maxAge: CODE_TTL_MS,
    });

    return res.status(200).json({
      success: true,
      message: "Código verificado correctamente. Ahora crea tu nueva contraseña.",
      data: { nombre: usuario.nombre },
    });
  } catch (error) {
    console.error("Error en verifyResetCode:", error.message);
    return res.status(500).json({
      success: false,
      message: "Error al verificar el código.",
      error: "SERVER_ERROR",
    });
  }
};

/**
 * Paso 3: Cambia la contraseña tras verificar el código de correo.
 */
export const resetPasswordWithCode = async (req, res) => {
  try {
    const { passwordNueva, confirmPassword } = req.body || {};
    const resetToken = req.cookies?.reset_token;

    if (!resetToken) {
      return res.status(401).json({
        success: false,
        message: "Tu verificación expiró. Solicita un nuevo código.",
        error: "NO_RESET_SESSION",
      });
    }

    if (!passwordNueva || !confirmPassword) {
      return res.status(400).json({
        success: false,
        message: "Ingresa y confirma tu nueva contraseña.",
        error: "MISSING_FIELDS",
      });
    }

    if (passwordNueva !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: "Las contraseñas no coinciden.",
        error: "PASSWORD_MISMATCH",
      });
    }

    if (passwordNueva.length < 8 || passwordNueva.length > 128) {
      return res.status(400).json({
        success: false,
        message: "La contraseña debe tener entre 8 y 128 caracteres.",
        error: "INVALID_PASSWORD_LENGTH",
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(resetToken, process.env.JWT_SECRET);
    } catch {
      res.clearCookie("reset_token", getOAuthCookieOptions(req, "/api/auth"));
      return res.status(401).json({
        success: false,
        message: "Tu sesión de verificación expiró. Solicita un nuevo código.",
        error: "TOKEN_EXPIRED",
      });
    }

    if (decoded.type !== "reset_password_otp") {
      return res.status(401).json({
        success: false,
        message: "Token de verificación inválido.",
        error: "INVALID_TOKEN_TYPE",
      });
    }

    const usuario = await Usuario.findById(decoded.id);
    if (
      !usuario ||
      usuario.eliminado ||
      !usuario.activo ||
      usuario.esGoogleAuth ||
      !usuario.passwordResetCodeVerified
    ) {
      res.clearCookie("reset_token", getOAuthCookieOptions(req, "/api/auth"));
      return res.status(404).json({
        success: false,
        message: "No pudimos completar el cambio de contraseña.",
        error: "USER_NOT_FOUND",
      });
    }

    const salt = await bcrypt.genSalt(12);
    usuario.password = await bcrypt.hash(passwordNueva, salt);
    usuario.passwordResetCodeHash = null;
    usuario.passwordResetCodeExpires = null;
    usuario.passwordResetCodeAttempts = 0;
    usuario.passwordResetCodeVerified = false;
    usuario.passwordResetBlockedUntil = null;
    usuario.passwordResetTokenAt = null;
    await usuario.save();

    res.clearCookie("reset_token", getOAuthCookieOptions(req, "/api/auth"));

    return res.status(200).json({
      success: true,
      message: "¡Contraseña actualizada exitosamente! Ya puedes iniciar sesión.",
    });
  } catch (error) {
    console.error("Error en resetPasswordWithCode:", error.message);
    return res.status(500).json({
      success: false,
      message: "Error al cambiar la contraseña.",
      error: "SERVER_ERROR",
    });
  }
};

// ═══════════════════════════════════════════════════════════════════════
// FLUJO LEGACY (MANTENIDO POR COMPATIBILIDAD)
// ═══════════════════════════════════════════════════════════════════════

export const verifyIdentity = async (req, res) => {
  try {
    const { cedula, email } = req.body;

    if (!cedula || !email) {
      return res.status(400).json({
        success: false,
        message: "Cédula y email son obligatorios.",
        error: "MISSING_FIELDS",
      });
    }

    const usuario = await Usuario.findOne({
      cedula: normalizarCedula(String(cedula)),
      email: String(email).trim().toLowerCase(),
    });

    if (!usuario) {
      return res.status(404).json({
        success: false,
        message: "No pudimos verificar esos datos.",
        error: "USER_NOT_FOUND",
      });
    }

    if (usuario.esGoogleAuth) {
      return res.status(400).json({
        success: false,
        message:
          "Esta cuenta usa Google para iniciar sesión. No puedes cambiar la contraseña aquí.",
        error: "GOOGLE_AUTH_USER",
      });
    }

    if (
      usuario.eliminado ||
      !usuario.activo ||
      usuario.estado === "bloqueado"
    ) {
      return res.status(403).json({
        success: false,
        message: "Tu cuenta está bloqueada o inactiva. Contacta al administrador.",
        error: "ACCOUNT_BLOCKED",
      });
    }

    if (
      usuario.passwordResetBlockedUntil &&
      usuario.passwordResetBlockedUntil > new Date()
    ) {
      const minutosRestantes = Math.ceil(
        (usuario.passwordResetBlockedUntil - new Date()) / 1000 / 60,
      );
      return res.status(429).json({
        success: false,
        message: `Debes esperar ${minutosRestantes} minuto(s) antes de volver a intentarlo con esta cédula y correo.`,
        error: "RESET_BLOCKED",
        minutosRestantes,
      });
    }

    const resetToken = jwt.sign(
      { id: usuario._id, type: "reset_password" },
      process.env.JWT_SECRET,
      { expiresIn: "5m" },
    );

    usuario.passwordResetTokenAt = new Date();
    await usuario.save();

    res.cookie("reset_token", resetToken, {
      ...getOAuthCookieOptions(req, "/api/auth"),
      maxAge: 5 * 60 * 1000,
    });

    enviarCorreoResetPassword(usuario, resetToken).catch((err) =>
      console.error("Error enviando correo de restablecimiento:", err.message),
    );

    return res.status(200).json({
      success: true,
      message: "Identidad verificada. Continúa con la nueva contraseña.",
      data: { nombre: usuario.nombre, rol: usuario.rol },
    });
  } catch (error) {
    console.error("Error en verifyIdentity:", error.message);
    return res.status(500).json({
      success: false,
      message: "Error al verificar identidad.",
      error: "SERVER_ERROR",
    });
  }
};

export const resetPassword = async (req, res) => {
  try {
    const { passwordNueva, confirmPassword } = req.body;
    const resetToken = req.cookies?.reset_token || req.body.resetToken;

    if (!resetToken || !passwordNueva || !confirmPassword) {
      return res.status(400).json({
        success: false,
        message: "Token, contraseña nueva y confirmación son obligatorios.",
        error: "MISSING_FIELDS",
      });
    }

    if (passwordNueva !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: "Las contraseñas no coinciden.",
        error: "PASSWORD_MISMATCH",
      });
    }

    if (passwordNueva.length < 8 || passwordNueva.length > 128) {
      return res.status(400).json({
        success: false,
        message: "La contraseña debe tener entre 8 y 128 caracteres.",
        error: "INVALID_PASSWORD_LENGTH",
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(resetToken, process.env.JWT_SECRET);
    } catch (err) {
      if (err.name === "TokenExpiredError") {
        const payload = jwt.decode(resetToken);
        if (payload?.id) {
          await Usuario.findByIdAndUpdate(payload.id, {
            passwordResetBlockedUntil: new Date(Date.now() + 20 * 60 * 1000),
          });
        }
        res.clearCookie("reset_token", getOAuthCookieOptions(req, "/api/auth"));
        return res.status(401).json({
          success: false,
          message:
            "El tiempo expiró (5 min). Debes esperar 20 minutos para volver a intentarlo con la misma cédula y correo.",
          error: "TOKEN_EXPIRED",
        });
      }
      res.clearCookie("reset_token", getOAuthCookieOptions(req, "/api/auth"));
      return res.status(401).json({
        success: false,
        message: "Token inválido.",
        error: "INVALID_TOKEN",
      });
    }

    if (decoded.type !== "reset_password") {
      return res.status(401).json({
        success: false,
        message: "Token inválido.",
        error: "INVALID_TOKEN_TYPE",
      });
    }

    const usuario = await Usuario.findById(decoded.id);
    if (!usuario || usuario.eliminado || !usuario.activo || usuario.esGoogleAuth) {
      res.clearCookie("reset_token", getOAuthCookieOptions(req, "/api/auth"));
      return res.status(404).json({
        success: false,
        message: "No pudimos procesar esta solicitud.",
        error: "USER_NOT_FOUND",
      });
    }

    if (
      usuario.passwordResetTokenAt &&
      decoded.iat * 1000 < usuario.passwordResetTokenAt.getTime() - 1000
    ) {
      res.clearCookie("reset_token", getOAuthCookieOptions(req, "/api/auth"));
      return res.status(401).json({
        success: false,
        message: "Token inválido. Solicita un nuevo restablecimiento.",
        error: "INVALID_TOKEN",
      });
    }

    const salt = await bcrypt.genSalt(12);
    usuario.password = await bcrypt.hash(passwordNueva, salt);
    usuario.passwordResetBlockedUntil = null;
    usuario.passwordResetTokenAt = null;
    await usuario.save();

    res.clearCookie("reset_token", getOAuthCookieOptions(req, "/api/auth"));

    return res.status(200).json({
      success: true,
      message: "¡Contraseña actualizada exitosamente! Ya puedes iniciar sesión.",
    });
  } catch (error) {
    console.error("Error en resetPassword:", error.message);
    return res.status(500).json({
      success: false,
      message: "Error al cambiar la contraseña.",
      error: "SERVER_ERROR",
    });
  }
};
