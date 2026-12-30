import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import {
  extraerErrorDeURL,
  procesarCallbackGoogle,
  limpiarURLParametros,
} from "@/config/googleOAuth";
import Loader from "@/components/common/Loader";
import { mostrarAlerta, alertaPerfilPendiente } from "@/utils/alertas";

const RUTA_POR_ROL = {
  admin: "/admin/dashboard",
  ciudadano: "/ciudadano/dashboard",
  candidato: "/candidato/dashboard",
};

const GoogleCallback = () => {
  const navigate = useNavigate();
  const { login } = useAuth();

  useEffect(() => {
    const manejarCallback = async () => {
      const errorInfo = extraerErrorDeURL();
      if (errorInfo) {
        limpiarURLParametros();
        mostrarAlerta("error", "Error de autenticación", errorInfo.message);
        navigate("/loginadmin", { replace: true });
        return;
      }

      try {
        const { usuario } = await procesarCallbackGoogle();
        login(usuario);
        limpiarURLParametros();

        const rutaDestino = RUTA_POR_ROL[usuario.rol] || "/loginadmin";

        // Si Google no entregó datos obligatorios (cédula, país), abrir el
        // formulario de perfil para completar el registro antes de continuar.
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
          "Has iniciado sesión con Google",
        );
        navigate(rutaDestino, { replace: true });
      } catch (error) {
        mostrarAlerta(
          "error",
          "Error al iniciar sesión",
          error.message || "Error al procesar la autenticación con Google",
        );
        navigate("/loginadmin", { replace: true });
      }
    };

    manejarCallback();
  }, [navigate, login]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br bg-white dark:bg-black">
      <div className="text-center">
        <Loader size="lg" />
        <p className="mt-4 text-gray-700 dark:text-gray-300 text-lg font-medium">
          Procesando autenticación con Google...
        </p>
      </div>
    </div>
  );
};

export default GoogleCallback;
