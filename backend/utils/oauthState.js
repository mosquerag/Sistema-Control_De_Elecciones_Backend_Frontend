import crypto from "node:crypto";

const OAUTH_STATE_COOKIE = "oauth_state";
const OAUTH_STATE_MAX_AGE = 10 * 60 * 1000; // 10 minutos

const baseCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  path: "/api/auth",
});

/**
 * Genera un state aleatorio e imprevisible para proteger el flujo OAuth
 * contra CSRF y lo guarda en una cookie httpOnly de corta duración.
 */
export const generarEstadoOAuth = (res) => {
  const state = crypto.randomBytes(24).toString("hex");
  res.cookie(OAUTH_STATE_COOKIE, state, {
    ...baseCookieOptions(),
    maxAge: OAUTH_STATE_MAX_AGE,
  });
  return state;
};

/**
 * Verifica en el callback que el state devuelto por Google coincide con el
 * emitido al iniciar el flujo. Siempre borra la cookie, incluso si falla.
 */
export const validarEstadoOAuth = (req, res) => {
  const esperado = req.cookies?.[OAUTH_STATE_COOKIE];
  const recibido = req.query?.state;

  res.clearCookie(OAUTH_STATE_COOKIE, baseCookieOptions());

  if (typeof esperado !== "string" || typeof recibido !== "string") return false;

  const esperadoBuf = Buffer.from(esperado);
  const recibidoBuf = Buffer.from(recibido);
  return (
    esperadoBuf.length === recibidoBuf.length &&
    crypto.timingSafeEqual(esperadoBuf, recibidoBuf)
  );
};

/**
 * Redirige al frontend con un error claro y sin exponer detalles internos.
 */
export const construirErrorOAuthRedirect = (res, code, message) => {
  const frontendUrl = (process.env.FRONTEND_URL || "http://localhost:5173").replace(
    /\/$/,
    "",
  );
  const params = new URLSearchParams({ error: code, message });
  return res.redirect(`${frontendUrl}/iniciosesion?${params.toString()}`);
};

const ERRORES_OAUTH = {
  ACCOUNT_PENDING: {
    code: "account_pending",
    message:
      "Tu cuenta está pendiente de aprobación por un administrador. Te avisaremos cuando sea aprobada.",
  },
  ACCOUNT_BLOCKED: {
    code: "account_blocked",
    message:
      "Tu cuenta está bloqueada o inactiva. Contacta al administrador del sistema.",
  },
  EMAIL_NOT_VERIFIED: {
    code: "email_not_verified",
    message: "Google no ha verificado el correo de esta cuenta.",
  },
  NO_EMAIL: {
    code: "oauth_failed",
    message: "Google no proporcionó un correo electrónico válido.",
  },
};

export const mapearErrorOAuth = (error) => {
  const clave = typeof error?.message === "string" ? error.message : "";
  return (
    ERRORES_OAUTH[clave] || {
      code: "oauth_failed",
      message:
        "No se pudo completar la autenticación con Google. Inténtalo de nuevo.",
    }
  );
};
