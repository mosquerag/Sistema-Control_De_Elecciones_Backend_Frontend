import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Eye,
  EyeOff,
  Lock,
  ArrowLeft,
  CheckCircle,
  KeyRound,
  Mail,
  ShieldCheck,
} from "lucide-react";
import Button from "@/components/common/Button";
import Input from "@/components/common/Input";
import Label from "@/components/common/Label";
import ThemeToggle from "@/components/ThemeToggle";
import GoogleLoginButton from "@/components/GoogleLoginButton";
import { mostrarAlerta } from "@/utils/alertas";
import API from "@/api/axios";

const ForgotPassword = () => {
  const navigate = useNavigate();
  // Paso: 1 = correo, 2 = código de 6 dígitos, 3 = nueva contraseña, 4 = éxito
  const [paso, setPaso] = useState(1);
  const [loading, setLoading] = useState(false);
  const [nombreUsuario, setNombre] = useState("");
  const [esCuentaGoogle, setEsCuentaGoogle] = useState(false);

  // Datos
  const [email, setEmail] = useState("");
  const [codigo, setCodigo] = useState("");
  const [passwordNueva, setPasswordNueva] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState({ nueva: false, confirmar: false });
  const [errores, setErrores] = useState({});
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const sendCodeRequest = async () => {
    const emailClean = email.trim().toLowerCase();
    if (!emailClean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) {
      setErrores({ email: "Ingresa un correo electrónico válido" });
      return;
    }
    setErrores({});
    setEsCuentaGoogle(false);
    setLoading(true);
    try {
      const res = await API.post("/auth/forgot-password/send-code", {
        email: emailClean,
      });
      setResendCooldown(45);
      setPaso(2);
      mostrarAlerta(
        "success",
        "Código enviado",
        res.data?.message ||
          "Revisa tu correo electrónico (y la carpeta de spam) para ver el código de 6 dígitos.",
      );
    } catch (error) {
      const data = error?.response?.data;
      if (data?.error === "GOOGLE_AUTH_USER") {
        setEsCuentaGoogle(true);
      } else {
        mostrarAlerta(
          "error",
          "No se pudo enviar el código",
          data?.message || "Intenta nuevamente en unos minutos.",
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSendCode = async (e) => {
    e.preventDefault();
    await sendCodeRequest();
  };

  const handleVerifyCode = async (e) => {
    e.preventDefault();
    const cleanCode = codigo.replace(/\D/g, "");
    if (cleanCode.length !== 6) {
      setErrores({ codigo: "Ingresa el código completo de 6 dígitos" });
      return;
    }
    setErrores({});
    setLoading(true);
    try {
      const res = await API.post("/auth/forgot-password/verify-code", {
        email: email.trim().toLowerCase(),
        codigo: cleanCode,
      });
      setNombre(res.data?.data?.nombre || "");
      setPaso(3);
    } catch (error) {
      const mensaje =
        error?.response?.data?.message || "Código incorrecto o expirado.";
      setErrores({ codigo: mensaje });
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!passwordNueva) errs.passwordNueva = "Ingresa la nueva contraseña";
    else if (passwordNueva.length < 8)
      errs.passwordNueva = "Mínimo 8 caracteres";
    else if (passwordNueva.length > 128)
      errs.passwordNueva = "Máximo 128 caracteres";
    if (passwordNueva !== confirmPassword)
      errs.confirmPassword = "Las contraseñas no coinciden";

    if (Object.keys(errs).length > 0) {
      setErrores(errs);
      return;
    }
    setErrores({});
    setLoading(true);
    try {
      await API.post("/auth/forgot-password/reset", {
        passwordNueva,
        confirmPassword,
      });
      setPaso(4);
    } catch (error) {
      const mensaje =
        error?.response?.data?.message || "Error al cambiar la contraseña";
      mostrarAlerta("error", "Error", mensaje);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-white dark:bg-black px-4 py-10">
      <div className="fixed top-4 right-4 z-50">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md">
        <button
          type="button"
          onClick={() => navigate("/iniciosesion")}
          className="mb-4 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300 hover:text-slate-800 dark:hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver al inicio de sesión
        </button>

        <div className="bg-white dark:bg-slate-900/95 border border-blue-100 dark:border-blue-950 rounded-2xl shadow-xl p-6 md:p-8">
          {/* Paso 1: Ingresar correo */}
          {paso === 1 && (
            <>
              <div className="text-center mb-8">
                <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-blue-100 dark:bg-slate-800 flex items-center justify-center">
                  <Mail
                    className="w-7 h-7 text-blue-700 dark:text-blue-300"
                    aria-hidden="true"
                  />
                </div>
                <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 mb-1">
                  ¿Olvidaste tu contraseña?
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Ingresa tu correo electrónico y te enviaremos un código de 6
                  dígitos para confirmar tu identidad.
                </p>
              </div>

              {esCuentaGoogle ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 p-4 text-sm text-slate-700 dark:text-slate-200">
                    Esta cuenta inicia sesión con Google y no tiene una
                    contraseña local para cambiar aquí.
                  </div>
                  <GoogleLoginButton
                    texto="Iniciar sesión con Google"
                    fullWidth
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setEsCuentaGoogle(false)}
                    className="w-full"
                  >
                    Probar otro correo
                  </Button>
                </div>
              ) : (
                <form
                  onSubmit={handleSendCode}
                  className="space-y-4"
                  noValidate
                >
                  <div>
                    <Label htmlFor="email">
                      Correo electrónico <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="email"
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (errores.email)
                          setErrores((p) => ({ ...p, email: null }));
                      }}
                      placeholder="correo@ejemplo.com"
                      error={errores.email}
                      className="!border-blue-300 dark:!border-blue-500 !bg-white dark:!bg-slate-700 !text-gray-900 dark:!text-white"
                    />
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    loading={loading}
                    className="w-full !bg-blue-950 dark:!bg-blue-800"
                  >
                    {loading ? "Enviando código..." : "Enviar código"}
                  </Button>
                </form>
              )}
            </>
          )}

          {/* Paso 2: Ingresar código de 6 dígitos */}
          {paso === 2 && (
            <>
              <div className="text-center mb-8">
                <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-blue-100 dark:bg-slate-800 flex items-center justify-center">
                  <ShieldCheck
                    className="w-7 h-7 text-blue-700 dark:text-blue-300"
                    aria-hidden="true"
                  />
                </div>
                <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 mb-1">
                  Verifica tu correo
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Ingresa el código de 6 dígitos que enviamos a{" "}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {email}
                  </strong>
                  . Expira en 10 minutos.
                </p>
              </div>

              <form
                onSubmit={handleVerifyCode}
                className="space-y-4"
                noValidate
              >
                <div>
                  <Label htmlFor="codigo">
                    Código de verificación{" "}
                    <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="codigo"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={codigo}
                    onChange={(e) => {
                      const soloDigitos = e.target.value
                        .replace(/\D/g, "")
                        .slice(0, 6);
                      setCodigo(soloDigitos);
                      if (errores.codigo)
                        setErrores((p) => ({ ...p, codigo: null }));
                    }}
                    placeholder="000000"
                    error={errores.codigo}
                    className="text-center tracking-[0.5em] text-xl font-bold !border-blue-300 dark:!border-blue-500 !bg-white dark:!bg-slate-700 !text-gray-900 dark:!text-white"
                  />
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  loading={loading}
                  className="w-full !bg-blue-950 dark:!bg-blue-800"
                >
                  {loading ? "Verificando..." : "Verificar código"}
                </Button>

                <div className="flex items-center justify-between text-xs pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPaso(1);
                      setCodigo("");
                      setErrores({});
                    }}
                    className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-white"
                  >
                    Cambiar correo
                  </button>
                  <button
                    type="button"
                    disabled={resendCooldown > 0 || loading}
                    onClick={sendCodeRequest}
                    className="font-semibold text-blue-700 dark:text-blue-400 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {resendCooldown > 0
                      ? `Reenviar en ${resendCooldown}s`
                      : "Reenviar código"}
                  </button>
                </div>
              </form>
            </>
          )}

          {/* Paso 3: Nueva contraseña */}
          {paso === 3 && (
            <>
              <div className="text-center mb-8">
                <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-blue-100 dark:bg-slate-800 flex items-center justify-center">
                  <KeyRound
                    className="w-7 h-7 text-blue-700 dark:text-blue-300"
                    aria-hidden="true"
                  />
                </div>
                <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 mb-1">
                  Nueva Contraseña
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {nombreUsuario ? `Hola ${nombreUsuario}, ` : ""}crea tu nueva
                  contraseña segura.
                </p>
              </div>

              <form
                onSubmit={handleResetPassword}
                className="space-y-4"
                noValidate
              >
                <div>
                  <Label htmlFor="passwordNueva">
                    Nueva Contraseña <span className="text-red-500">*</span>
                  </Label>
                  <div className="relative">
                    <Input
                      id="passwordNueva"
                      type={showPass.nueva ? "text" : "password"}
                      value={passwordNueva}
                      onChange={(e) => {
                        setPasswordNueva(e.target.value);
                        if (errores.passwordNueva)
                          setErrores((p) => ({ ...p, passwordNueva: null }));
                      }}
                      placeholder="Mínimo 8 caracteres"
                      error={errores.passwordNueva}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setShowPass((p) => ({ ...p, nueva: !p.nueva }))
                      }
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                    >
                      {showPass.nueva ? (
                        <EyeOff className="w-5 h-5" />
                      ) : (
                        <Eye className="w-5 h-5" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <Label htmlFor="confirmPassword">
                    Confirmar Contraseña <span className="text-red-500">*</span>
                  </Label>
                  <div className="relative">
                    <Input
                      id="confirmPassword"
                      type={showPass.confirmar ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (errores.confirmPassword)
                          setErrores((p) => ({ ...p, confirmPassword: null }));
                      }}
                      placeholder="Repite tu nueva contraseña"
                      error={errores.confirmPassword}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setShowPass((p) => ({ ...p, confirmar: !p.confirmar }))
                      }
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                    >
                      {showPass.confirmar ? (
                        <EyeOff className="w-5 h-5" />
                      ) : (
                        <Eye className="w-5 h-5" />
                      )}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  loading={loading}
                  className="w-full !bg-blue-950 dark:!bg-blue-800"
                >
                  <Lock className="w-4 h-4" />
                  {loading ? "Cambiando..." : "Cambiar Contraseña"}
                </Button>
              </form>
            </>
          )}

          {/* Paso 4: Éxito */}
          {paso === 4 && (
            <div className="text-center py-4">
              <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
              <h1 className="text-2xl font-bold text-blue-800 dark:text-blue-300 mb-2">
                ¡Contraseña actualizada!
              </h1>
              <p className="text-slate-500 dark:text-slate-400 mb-6">
                Tu contraseña ha sido cambiada exitosamente. Ya puedes iniciar
                sesión con tu nueva contraseña.
              </p>
              <Button
                variant="primary"
                onClick={() => navigate("/iniciosesion")}
                className="w-full !bg-blue-950 dark:!bg-blue-800"
                size="lg"
              >
                Ir al Inicio de Sesión
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ForgotPassword;
