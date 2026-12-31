import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import Usuario from "../models/Usuario.js";
import Notificacion from "../models/Notificacion.js";
import {
  getEmailProvider,
  notificarLoginGoogleAlUsuario,
  notificarRegistroGoogleAlUsuario,
} from "../utils/mailer.js";
import {
  OAUTH_NONCE_COOKIE,
  consumeOAuthState,
  createOAuthState,
  getAppUrl,
  getGoogleRedirectUri,
  getOAuthCookieOptions,
  isGoogleOAuthReady,
  renderEmailVerifiedHtml,
  renderOAuthCallbackHtml,
} from "../utils/oauthHelpers.js";
import { detectCountryFromRequest, resolveCountryFromLocale } from "../utils/countryResolver.js";

const GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";
const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas

const hashToken = (token) =>
  crypto.createHash("sha256").update(String(token), "utf8").digest("hex");

const issueSessionCookies = (req, res, usuario) => {
  const payload = {
    id: usuario._id,
    rol: usuario.rol,
    email: usuario.email,
  };
  const accessToken = jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: process.env.NODE_ENV === "production" ? "15m" : "24h",
  });
  const refreshToken = jwt.sign(payload, process.env.JWT_REFRESH_SECRET, {
    expiresIn: "7d",
  });

  const baseCookie = getOAuthCookieOptions(req, "/");
  res.cookie("access_token", accessToken, {
    ...baseCookie,
    maxAge: process.env.NODE_ENV === "production" ? 15 * 60 * 1000 : 24 * 60 * 60 * 1000,
  });
  res.cookie("refresh_token", refreshToken, {
    ...baseCookie,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
};

export const getGoogleOAuthStatus = (_req, res) => {
  return res.json({
    success: true,
    configured: isGoogleOAuthReady(),
    redirectUri: getGoogleRedirectUri(),
    emailProvider: getEmailProvider(),
  });
};

/**
 * 1. Devuelve la URL oficial de autorización de Google para abrir en popup.
 *    Emite una cookie HttpOnly `oauth_state_nonce` ligada al navegador.
 */
export const getGoogleOAuthUrl = (req, res) => {
  if (!isGoogleOAuthReady()) {
    return res.status(500).json({
      success: false,
      message:
        "Google OAuth no está configurado en el servidor. Configura GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en Settings > Secrets.",
      error: "OAUTH_NOT_CONFIGURED",
    });
  }

  const { state, nonce } = createOAuthState();
  res.cookie(OAUTH_NONCE_COOKIE, nonce, {
    ...getOAuthCookieOptions(req, "/auth/callback"),
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: getGoogleRedirectUri(),
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });

  return res.json({
    success: true,
    url: `${GOOGLE_AUTHORIZE_URL}?${params.toString()}`,
  });
};

/**
 * 2. Callback de Google OAuth (GET /auth/callback y GET /auth/callback/).
 *    Devuelve siempre una página HTML mínima que envía postMessage al iframe padre.
 */
export const handleGoogleOAuthCallback = async (req, res) => {
  const error = typeof req.query.error === "string" ? req.query.error : undefined;
  const code = typeof req.query.code === "string" ? req.query.code : undefined;
  const state = typeof req.query.state === "string" ? req.query.state : undefined;
  const stateNonce = req.cookies?.[OAUTH_NONCE_COOKIE];

  res.clearCookie(OAUTH_NONCE_COOKIE, getOAuthCookieOptions(req, "/auth/callback"));

  if (error || !code || !consumeOAuthState(state, stateNonce)) {
    return res.status(400).type("html").send(
      renderOAuthCallbackHtml({
        type: "OAUTH_AUTH_ERROR",
        error:
          error === "access_denied"
            ? "Cancelaste el inicio de sesión con Google."
            : "La solicitud de Google no pudo verificarse por seguridad. Intenta nuevamente.",
      }),
    );
  }

  if (mongoose.connection.readyState !== 1) {
    return res.status(500).type("html").send(
      renderOAuthCallbackHtml({
        type: "OAUTH_AUTH_ERROR",
        error:
          "La base de datos está desconectada temporalmente. Conecta MONGO para completar el registro o inicio de sesión.",
      }),
    );
  }

  try {
    // Intercambiar código por tokens con Google en el servidor
    const tokenResp = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: process.env.GOOGLE_CLIENT_ID || "",
        client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
        code,
        redirect_uri: getGoogleRedirectUri(),
      }),
    });

    const tokenData = await tokenResp.json().catch(() => ({}));
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || "Token exchange failed");
    }

    // Obtener perfil verificado de Google OpenID Connect
    const userInfoResp = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = await userInfoResp.json().catch(() => ({}));

    const email = String(profile.email || "").trim().toLowerCase();
    if (!userInfoResp.ok || !email) {
      throw new Error("Google no devolvió un correo electrónico válido.");
    }
    if (profile.email_verified !== true) {
      return res.status(400).type("html").send(
        renderOAuthCallbackHtml({
          type: "OAUTH_AUTH_ERROR",
          error: "Google no ha verificado el correo electrónico de esta cuenta.",
        }),
      );
    }

    const googleId = String(profile.sub || "");
    const nombre = String(profile.name || email.split("@")[0]).trim();
    const fotoPerfil = profile.picture || null;

    // Detectar país desde locale de Google o ubicación de la solicitud
    const localeCountry = resolveCountryFromLocale(profile.locale);
    const detectedCountry = localeCountry
      ? localeCountry.nameEs
      : (await detectCountryFromRequest(req)).country;

    let usuario = googleId ? await Usuario.findOne({ googleId }) : null;
    if (!usuario) usuario = await Usuario.findOne({ email });

    if (usuario) {
      if (usuario.eliminado || !usuario.activo || usuario.estado === "bloqueado") {
        return res.status(403).type("html").send(
          renderOAuthCallbackHtml({
            type: "OAUTH_AUTH_ERROR",
            error: "Tu cuenta está bloqueada o inactiva. Contacta al administrador.",
          }),
        );
      }

      if (usuario.estado !== "activo") {
        return res.status(403).type("html").send(
          renderOAuthCallbackHtml({
            type: "OAUTH_AUTH_PENDING",
            message:
              "Tu cuenta está pendiente de aprobación por un administrador. Revisa tu correo de confirmación mientras tanto.",
          }),
        );
      }

      let changed = false;
      if (googleId && !usuario.googleId) {
        usuario.googleId = googleId;
        usuario.esGoogleAuth = true;
        changed = true;
      }
      if (fotoPerfil && !usuario.fotoPerfil) {
        usuario.fotoPerfil = fotoPerfil;
        changed = true;
      }
      if (detectedCountry && !usuario.pais) {
        usuario.pais = detectedCountry;
        changed = true;
      }
      if (changed) await usuario.save();

      issueSessionCookies(req, res, usuario);
      notificarLoginGoogleAlUsuario(usuario).catch((err) =>
        console.error("Error enviando aviso de login Google:", err.message),
      );

      return res.type("html").send(
        renderOAuthCallbackHtml({ type: "OAUTH_AUTH_SUCCESS" }),
      );
    }

    // Nuevo registro con Google: genera token único de confirmación "¿Fuiste tú?"
    const rawVerifyToken = crypto.randomBytes(32).toString("hex");
    const verifyUrl = `${getAppUrl()}/api/auth/verify-google-email?token=${encodeURIComponent(rawVerifyToken)}`;

    // Evitar colisión de índice unique en `nombre`
    let nombreUnico = nombre.slice(0, 100);
    const existeNombre = await Usuario.findOne({ nombre: nombreUnico }).select("_id").lean();
    if (existeNombre) {
      nombreUnico = `${nombre.slice(0, 92)} ${crypto.randomInt(1000, 9999)}`;
    }

    const nuevoUsuario = new Usuario({
      nombre: nombreUnico,
      email,
      googleId,
      fotoPerfil,
      rol: "ciudadano",
      estado: "pendiente_aprobacion",
      activo: true,
      esGoogleAuth: true,
      pais: detectedCountry,
      perfilPendiente: true,
      emailVerificado: false,
      emailVerifyTokenHash: hashToken(rawVerifyToken),
      emailVerifyTokenExpires: new Date(Date.now() + VERIFY_TOKEN_TTL_MS),
    });
    await nuevoUsuario.save();

    await Notificacion.create({
      tipo: "nuevo_registro",
      tipoUsuario: "ciudadano",
      idUsuario: nuevoUsuario._id,
      pais: nuevoUsuario.pais || null,
      idPais: nuevoUsuario.idPais || null,
      mensaje: `Nuevo registro con Google pendiente de aprobación: ${nuevoUsuario.nombre}`,
      datos: {
        nombre: nuevoUsuario.nombre,
        email: nuevoUsuario.email,
        rol: "ciudadano",
        pais: nuevoUsuario.pais || null,
        esGoogleAuth: true,
      },
      visible: true,
      procesada: false,
      prioridad: "media",
    }).catch(() => {});

    // Enviar correo de confirmación "¿Fuiste tú?" al usuario (Brevo / Gmail)
    notificarRegistroGoogleAlUsuario(nuevoUsuario, verifyUrl).catch((err) =>
      console.error("Error enviando correo de confirmación Google:", err.message),
    );

    return res.type("html").send(
      renderOAuthCallbackHtml({
        type: "OAUTH_AUTH_PENDING",
        message:
          "¡Registro completado con Google! Te enviamos un correo para confirmar que fuiste tú. Tu cuenta quedará lista cuando un administrador la apruebe.",
      }),
    );
  } catch (err) {
    console.error("Google OAuth popup callback error:", err.message);
    return res.status(500).type("html").send(
      renderOAuthCallbackHtml({
        type: "OAUTH_AUTH_ERROR",
        error: "No se pudo completar el inicio de sesión con Google. Intenta de nuevo.",
      }),
    );
  }
};

/**
 * 3. Confirmación desde el correo: "¿Fuiste tú quien se registró con Google?"
 */
export const verifyGoogleEmailLink = async (req, res) => {
  try {
    const rawToken = typeof req.query.token === "string" ? req.query.token.trim() : "";
    if (!rawToken || rawToken.length < 32) {
      return res.status(400).type("html").send(
        renderEmailVerifiedHtml({
          success: false,
          title: "Enlace inválido",
          message: "El enlace de confirmación no es válido o está incompleto.",
        }),
      );
    }

    if (mongoose.connection.readyState !== 1) {
      return res.status(500).type("html").send(
        renderEmailVerifiedHtml({
          success: false,
          title: "Base de datos no disponible",
          message: "Intenta abrir este enlace nuevamente en unos momentos.",
        }),
      );
    }

    const tokenHash = hashToken(rawToken);
    const usuario = await Usuario.findOne({
      emailVerifyTokenHash: tokenHash,
      emailVerifyTokenExpires: { $gt: new Date() },
    });

    if (!usuario) {
      return res.status(400).type("html").send(
        renderEmailVerifiedHtml({
          success: false,
          title: "Enlace expirado o ya utilizado",
          message:
            "Este enlace de confirmación venció o tu registro ya fue confirmado anteriormente.",
        }),
      );
    }

    usuario.emailVerificado = true;
    usuario.emailVerifyTokenHash = null;
    usuario.emailVerifyTokenExpires = null;
    await usuario.save();

    return res.type("html").send(
      renderEmailVerifiedHtml({
        success: true,
        title: "¡Registro confirmado!",
        message: `Gracias, ${usuario.nombre}. Confirmaste que fuiste tú quien registró tu cuenta de Google (${usuario.email}) en VoteSecure.`,
      }),
    );
  } catch (error) {
    console.error("Error en verifyGoogleEmailLink:", error.message);
    return res.status(500).type("html").send(
      renderEmailVerifiedHtml({
        success: false,
        title: "Error al confirmar",
        message: "Ocurrió un error al validar tu confirmación. Intenta más tarde.",
      }),
    );
  }
};
