import API from "@/api/axios";
import { mostrarAlerta } from "@/utils/alertas";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";

export const isGoogleOAuthConfigured = () => {
  return !!GOOGLE_CLIENT_ID && GOOGLE_CLIENT_ID !== "undefined";
};

export const getGoogleAuthUrl = () => {
  return `${API_URL}/api/auth/google`;
};

const MENSAJES_ERROR_OAUTH = {
  oauth_not_configured:
    "El inicio de sesión con Google no está configurado en el servidor.",
  invalid_oauth_state:
    "La solicitud de Google no pudo verificarse por seguridad. Inténtalo de nuevo.",
  account_pending:
    "Tu cuenta está pendiente de aprobación por un administrador.",
  account_blocked:
    "Tu cuenta está bloqueada o inactiva. Contacta al administrador.",
  email_not_verified: "Google no ha verificado el correo de esta cuenta.",
  oauth_failed: "No se pudo completar la autenticación con Google.",
  server_error: "Ocurrió un error al procesar la autenticación con Google.",
};

export const extraerErrorDeURL = () => {
  const params = new URLSearchParams(window.location.search);
  if (!params.has("error")) return null;
  const error = params.get("error");
  return {
    error,
    message:
      params.get("message") ||
      MENSAJES_ERROR_OAUTH[error] ||
      "Error de autenticación con Google",
  };
};

/**
 * Muestra una alerta clara si el backend redirigió con un error de OAuth
 * y limpia los parámetros de la URL para no repetirla en recargas.
 */
export const mostrarErrorOAuthEnURL = () => {
  const errorInfo = extraerErrorDeURL();
  if (!errorInfo) return false;
  mostrarAlerta("error", "Error de autenticación", errorInfo.message);
  limpiarURLParametros();
  return true;
};

export const procesarCallbackGoogle = async () => {
  const response = await API.get("/auth/verify-token");
  if (!response.data?.success) {
    throw new Error("No se pudo verificar la sesión");
  }
  const usuario = response.data.data?.usuario;
  if (!usuario) throw new Error("No se pudo obtener información del usuario");
  return { usuario };
};

export const limpiarURLParametros = () => {
  const url = new URL(window.location.href);
  url.search = "";
  window.history.replaceState({}, document.title, url.toString());
};
