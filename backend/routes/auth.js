import express from "express";
import passport from "passport";

import {
  registerAdmin,
  registerCiudadano,
  registerCandidato,
  registerAdminByAdmin,
  registerCiudadanoByAdmin,
  registerCandidatoByAdmin,
  loginAdmin,
  loginCiudadano,
  loginCandidato,
  googleCallback,
  googleRegister,
  logout,
  verifyToken as verifyTokenController,
  refreshToken as refreshTokenController,
  cambiarPassword,
} from "../controllers/authController.js";
import { verifyIdentity, resetPassword } from "../controllers/forgotPasswordController.js";
import { isGoogleOAuthConfigured } from "../config/googleOAuth.js";
import {
  construirErrorOAuthRedirect,
  generarEstadoOAuth,
  mapearErrorOAuth,
  validarEstadoOAuth,
} from "../utils/oauthState.js";
import { verifyToken } from "../middlewares/verifyToken.js";
import { esAdmin } from "../middlewares/roleMiddleware.js";
import { validateAuthInputs } from "../middlewares/sanitize.js";
import {
  loginLimiter,
  registerLimiter,
  passwordResetLimiter,
} from "../middlewares/rateLimiter.js";

const router = express.Router();

// ── REGISTRO PÚBLICO ──────────────────────────────────────────────────
// El admin se activa de inmediato; ciudadano y candidato quedan pendientes
// de aprobación. Ninguna de estas rutas exige sesión ni token.
router.post(
  "/register/admin",
  registerLimiter,
  validateAuthInputs,
  registerAdmin,
);
router.post(
  "/register/ciudadano",
  registerLimiter,
  validateAuthInputs,
  registerCiudadano,
);
router.post(
  "/register/candidato",
  registerLimiter,
  validateAuthInputs,
  registerCandidato,
);

// ── RECUPERACIÓN DE CONTRASEÑA (una sola definición, con rate limit) ──
router.post("/verify-identity", passwordResetLimiter, verifyIdentity);
router.post("/reset-password", passwordResetLimiter, resetPassword);

// ── REGISTRO POR ADMIN (protegido) ───────────────────────────────────
router.post(
  "/admin/register/admin",
  verifyToken,
  esAdmin,
  validateAuthInputs,
  registerAdminByAdmin,
);
router.post(
  "/admin/register/ciudadano",
  verifyToken,
  esAdmin,
  validateAuthInputs,
  registerCiudadanoByAdmin,
);
router.post(
  "/admin/register/candidato",
  verifyToken,
  esAdmin,
  validateAuthInputs,
  registerCandidatoByAdmin,
);

// ── LOGIN ─────────────────────────────────────────────────────────────
router.post("/login/admin", loginLimiter, validateAuthInputs, loginAdmin);
router.post(
  "/login/ciudadano",
  loginLimiter,
  validateAuthInputs,
  loginCiudadano,
);
router.post(
  "/login/candidato",
  loginLimiter,
  validateAuthInputs,
  loginCandidato,
);

// ── GOOGLE OAUTH ──────────────────────────────────────────────────────
router.get("/google", (req, res, next) => {
  if (!isGoogleOAuthConfigured()) {
    return construirErrorOAuthRedirect(
      res,
      "oauth_not_configured",
      "El inicio de sesión con Google no está configurado en el servidor. Contacta al administrador.",
    );
  }

  // State aleatorio + cookie httpOnly para evitar CSRF. Nunca se envía un rol.
  const state = generarEstadoOAuth(res);
  return passport.authenticate("google", {
    scope: ["profile", "email"],
    state,
    session: false,
  })(req, res, next);
});

router.get("/google/callback", (req, res, next) => {
  if (!validarEstadoOAuth(req, res)) {
    return construirErrorOAuthRedirect(
      res,
      "invalid_oauth_state",
      "La solicitud de Google no pudo verificarse por seguridad. Inténtalo de nuevo.",
    );
  }

  return passport.authenticate("google", { session: false }, (err, usuario) => {
    if (err || !usuario) {
      const { code, message } = mapearErrorOAuth(err);
      return construirErrorOAuthRedirect(res, code, message);
    }
    req.user = usuario;
    return googleCallback(req, res, next);
  })(req, res, next);
});

router.post("/google/register", registerLimiter, verifyToken, googleRegister);

// ── GESTIÓN DE SESIÓN ─────────────────────────────────────────────────
router.post("/logout", verifyToken, logout);
router.get("/verify-token", verifyToken, verifyTokenController);
router.post("/refresh-token", refreshTokenController);
router.put("/change-password", verifyToken, cambiarPassword);

export default router;
