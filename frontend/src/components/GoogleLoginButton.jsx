import { useEffect, useRef, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import API from "@/api/axios";
import { useAuth } from "@/hooks/useAuth";
import { alertaPerfilPendiente, mostrarAlerta } from "@/utils/alertas";

const RUTA_POR_ROL = {
  admin: "/admin/dashboard",
  ciudadano: "/ciudadano/dashboard",
  candidato: "/candidato/dashboard",
};

const GoogleLoginButton = ({
  texto = "Continuar con Google",
  fullWidth = false,
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const popupRef = useRef(null);
  const pollTimerRef = useRef(null);
  const navigate = useNavigate();
  const { login } = useAuth();

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const finalizeSignedIn = useCallback(async () => {
    try {
      const response = await API.get("/auth/verify-token");
      const usuario = response.data?.data?.usuario;
      if (!usuario) {
        mostrarAlerta(
          "error",
          "No se pudo verificar la sesión",
          "Intenta iniciar sesión nuevamente.",
        );
        return;
      }

      login(usuario);
      const rutaDestino = RUTA_POR_ROL[usuario.rol] || "/";

      if (usuario.perfilPendiente) {
        await alertaPerfilPendiente(usuario.rol);
        navigate(rutaDestino, {
          replace: true,
          state: { abrirConfiguracion: true },
        });
        return;
      }

      mostrarAlerta(
        "success",
        `¡Bienvenido, ${usuario.nombre}!`,
        "Has iniciado sesión con Google.",
      );
      navigate(rutaDestino, { replace: true });
    } catch {
      // Silencioso cuando el popup se cerró manualmente sin iniciar sesión
    }
  }, [login, navigate]);

  useEffect(() => {
    const handleMessage = async (event) => {
      // Validación estricta: solo aceptar mensajes del mismo origen exacto y de nuestro popup
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      const data = event.data || {};
      if (data.type === "OAUTH_AUTH_SUCCESS") {
        stopPolling();
        popupRef.current = null;
        setIsLoading(false);
        await finalizeSignedIn();
      } else if (data.type === "OAUTH_AUTH_PENDING") {
        stopPolling();
        popupRef.current = null;
        setIsLoading(false);
        mostrarAlerta(
          "info",
          "Confirma tu registro en tu correo",
          data.message ||
            "Tu cuenta fue creada con Google. Revisa tu correo para confirmar que fuiste tú.",
        );
      } else if (data.type === "OAUTH_AUTH_ERROR") {
        stopPolling();
        popupRef.current = null;
        setIsLoading(false);
        mostrarAlerta(
          "error",
          "Error de autenticación",
          data.error || "No se pudo completar el inicio de sesión con Google.",
        );
      }
    };

    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("message", handleMessage);
      stopPolling();
    };
  }, [finalizeSignedIn, stopPolling]);

  const handleGoogleLogin = async () => {
    try {
      setIsLoading(true);
      const resp = await fetch("/api/auth/google/url", {
        credentials: "include",
      });
      const payload = await resp.json().catch(() => ({}));
      if (!resp.ok || !payload.url) {
        mostrarAlerta(
          "error",
          "Google OAuth no disponible",
          payload.message ||
            "Configura GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en Settings > Secrets.",
        );
        setIsLoading(false);
        return;
      }

      const popup = window.open(
        payload.url,
        "votesecure_google_oauth",
        "width=520,height=680",
      );

      if (!popup) {
        setIsLoading(false);
        mostrarAlerta(
          "warning",
          "Ventana bloqueada",
          "Permite las ventanas emergentes (popups) en tu navegador para continuar con Google.",
        );
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setIsLoading(false);
        // Si COOP cortó window.opener, verificamos si la sesión quedó activa
        try {
          const check = await fetch("/api/auth/verify-token", {
            credentials: "include",
          });
          if (check.ok) {
            await finalizeSignedIn();
          }
        } catch {
          // Popup cerrado manualmente por el usuario
        }
      }, 500);
    } catch {
      mostrarAlerta(
        "error",
        "Error",
        "Ocurrió un error al intentar conectar con Google.",
      );
      setIsLoading(false);
    }
  };

  return (
    <button
      onClick={handleGoogleLogin}
      disabled={isLoading}
      type="button"
      aria-label={texto}
      className={`${fullWidth ? "w-full" : ""} flex items-center justify-center gap-3 bg-blue-900/95 dark:bg-blue-800 border-2 border-blue-400 dark:border-blue-400 text-white dark:text-gray-200 font-semibold py-3 px-6 rounded-xl hover:bg-blue-500 dark:hover:bg-blue-600 hover:border-blue-400 dark:hover:border-blue-400 transition-all duration-200 shadow-sm hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}
    >
      {isLoading ? (
        <svg
          className="animate-spin h-5 w-5 text-white"
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
          />
        </svg>
      ) : (
        <svg
          className="w-5 h-5 flex-shrink-0"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            fill="#4285F4"
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
          />
          <path
            fill="#34A853"
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
          />
          <path
            fill="#FBBC05"
            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
          />
          <path
            fill="#EA4335"
            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
          />
        </svg>
      )}
      <span>{isLoading ? "Conectando..." : texto}</span>
    </button>
  );
};

export default GoogleLoginButton;