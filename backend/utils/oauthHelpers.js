import crypto from "node:crypto";

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutos
const MAX_PENDING_STATES = 1000;

const globalStore = globalThis;
const pendingStates = (globalStore.__votesecureOAuthStates ??= new Map());

export const OAUTH_NONCE_COOKIE = "oauth_state_nonce";

export const getAppUrl = () => {
  const raw =
    process.env.APP_URL ||
    process.env.FRONTEND_URL ||
    `http://localhost:${process.env.PORT || 3000}`;
  return raw.replace(/\/+$/, "");
};

export const getExpectedOrigin = () => {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    return "http://localhost:3000";
  }
};

export const isHttpsRequest = (req) => {
  if (process.env.NODE_ENV === "production") return true;
  if (req?.secure) return true;
  const proto = req?.headers?.["x-forwarded-proto"];
  if (typeof proto === "string" && proto.split(",")[0].trim() === "https") {
    return true;
  }
  return getAppUrl().startsWith("https://");
};

export const getGoogleRedirectUri = () => `${getAppUrl()}/auth/callback`;

export const isGoogleOAuthReady = () =>
  Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export const getOAuthCookieOptions = (req, path = "/") => {
  const secure = isHttpsRequest(req);
  return {
    httpOnly: true,
    secure,
    sameSite: secure ? "none" : "lax",
    path,
  };
};

export const isAllowedRequestOrigin = (originHeader) => {
  if (!originHeader) return false;
  if (originHeader === getExpectedOrigin()) return true;
  if (/^https?:\/\/localhost:\d+$/.test(originHeader)) return true;
  return false;
};

const sha256Hex = (value) =>
  crypto.createHash("sha256").update(String(value), "utf8").digest("hex");

export const createOAuthState = () => {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString("hex");
  const nonce = crypto.randomBytes(32).toString("hex");
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
};

export const consumeOAuthState = (incomingState, cookieNonce) => {
  if (
    typeof incomingState !== "string" ||
    typeof cookieNonce !== "string" ||
    !incomingState ||
    !cookieNonce
  ) {
    return false;
  }

  const entry = pendingStates.get(incomingState);
  if (!entry) return false;
  pendingStates.delete(incomingState); // De un solo uso
  if (entry.expiresAt <= Date.now()) return false;

  const expectedBuf = Buffer.from(entry.nonceHash, "utf8");
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), "utf8");
  return (
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf)
  );
};

export const renderOAuthCallbackHtml = ({ type, error, message } = {}) => {
  const payload =
    type === "OAUTH_AUTH_SUCCESS"
      ? { type: "OAUTH_AUTH_SUCCESS" }
      : type === "OAUTH_AUTH_PENDING"
        ? {
            type: "OAUTH_AUTH_PENDING",
            message:
              message ||
              "Tu cuenta fue creada con Google. Revisa tu correo para confirmar que fuiste tú.",
          }
        : {
            type: "OAUTH_AUTH_ERROR",
            error: error || message || "No se pudo completar el inicio de sesión con Google.",
          };

  const safeJson = JSON.stringify(payload).replace(/</g, "\\u003c");
  const statusText =
    payload.type === "OAUTH_AUTH_SUCCESS"
      ? "Autenticación completada. Esta ventana se cerrará automáticamente."
      : payload.type === "OAUTH_AUTH_PENDING"
        ? "Cuenta registrada con Google. Esta ventana se cerrará automáticamente."
        : "No se pudo completar la autenticación. Puedes cerrar esta ventana.";

  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>VoteSecure — Google OAuth</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; display: flex; min-height: 100vh; margin: 0; align-items: center; justify-content: center; background: #0f172a; color: #f8fafc; padding: 24px; text-align: center; }
      .card { max-width: 420px; background: #1e293b; border: 1px solid #334155; border-radius: 16px; padding: 28px; }
    </style>
  </head>
  <body>
    <div class="card">
      <p>${statusText}</p>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
  </body>
</html>`;
};

const escapeHtml = (str) =>
  String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export const renderEmailVerifiedHtml = ({ success, title, message }) => {
  const accent = success ? "#10b981" : "#f59e0b";
  const icon = success ? "✓" : "!";
  const appUrl = escapeHtml(getAppUrl());
  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)} — VoteSecure</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; display: flex; min-height: 100vh; margin: 0; align-items: center; justify-content: center; background: #f1f5f9; color: #0f172a; padding: 24px; }
      .card { max-width: 460px; width: 100%; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 16px; padding: 32px; text-align: center; box-shadow: 0 10px 25px rgba(15, 23, 42, 0.08); }
      .badge { width: 56px; height: 56px; margin: 0 auto 16px; border-radius: 999px; background: ${accent}; color: #fff; font-size: 28px; font-weight: 700; display: flex; align-items: center; justify-content: center; }
      h1 { font-size: 22px; margin: 0 0 10px; color: #0f172a; }
      p { font-size: 14px; line-height: 1.6; color: #475569; margin: 0 0 24px; }
      a.btn { display: inline-block; background: #1e3a8a; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 12px 24px; border-radius: 10px; }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="badge">${icon}</div>
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(message)}</p>
      <a class="btn" href="${appUrl}">Volver a VoteSecure</a>
    </div>
  </body>
</html>`;
};
