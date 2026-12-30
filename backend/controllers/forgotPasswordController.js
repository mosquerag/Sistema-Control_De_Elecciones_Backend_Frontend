import Usuario from "../models/Usuario.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { enviarCorreoResetPassword } from "../utils/mailer.js";
import { normalizarCedula } from "../utils/cedula.js";

const isProduction = process.env.NODE_ENV === "production";

const cookieOpciones = () => ({
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? "none" : "lax",
  path: "/api/auth",
});

/**
 * Verifica cédula + email y emite un token de restablecimiento de 5 minutos
 * EXCLUSIVAMENTE en una cookie httpOnly y en el correo del usuario.
 * El token nunca se devuelve en el JSON de la respuesta.
 */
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
      ...cookieOpciones(),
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
        res.clearCookie("reset_token", cookieOpciones());
        return res.status(401).json({
          success: false,
          message:
            "El tiempo expiró (5 min). Debes esperar 20 minutos para volver a intentarlo con la misma cédula y correo.",
          error: "TOKEN_EXPIRED",
        });
      }
      res.clearCookie("reset_token", cookieOpciones());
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
      res.clearCookie("reset_token", cookieOpciones());
      return res.status(404).json({
        success: false,
        message: "No pudimos procesar esta solicitud.",
        error: "USER_NOT_FOUND",
      });
    }

    // Un token anterior queda invalidado si se solicitó uno más reciente
    if (
      usuario.passwordResetTokenAt &&
      decoded.iat * 1000 < usuario.passwordResetTokenAt.getTime() - 1000
    ) {
      res.clearCookie("reset_token", cookieOpciones());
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

    res.clearCookie("reset_token", cookieOpciones());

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
