import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import session from "express-session";
import passport from "passport";
import MongoStore from "connect-mongo";
import mongoose from "mongoose";

import connectDB from "./utils/db.js";
import "./config/googleOAuth.js";

// Middlewares de seguridad
import { sanitizeMongo, sanitizeInputs } from "./middlewares/sanitize.js";
import {
  apiLimiter,
  loginLimiter,
  registerLimiter,
  voteLimiter,
  publicLimiter,
} from "./middlewares/rateLimiter.js";

// Rutas
import authRoutes from "./routes/auth.js";
import approvalRoutes from "./routes/approval.js";
import profileRoutes from "./routes/profile.js";
import notificacionesRoutes from "./routes/notificaciones.js";
import candidatosRoutes from "./routes/candidatos.js";
import ciudadanosRoutes from "./routes/ciudadanos.js";
import eleccionesRoutes from "./routes/elecciones.js";
import estadisticasRoutes from "./routes/estadisticas.js";
import paisesRoutes from "./routes/paises.js";
import tiposEleccionesRoutes from "./routes/tiposElecciones.js";
import usuariosRoutes from "./routes/usuarios.js";
import votosRoutes from "./routes/votos.js";
import publicRoutes from "./routes/public.js";
import encuestasRoutes from "./routes/encuestas.js";
import { handleGoogleOAuthCallback } from "./controllers/googleOAuthPopupController.js";
import { detectCountryFromRequest } from "./utils/countryResolver.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIST = path.resolve(__dirname, "../frontend/dist");

// ── Cargar variables de entorno ──────────────────────────────────────
dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";

// ── Fallbacks seguros para arranque sin .env completo ────────────────
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = crypto.randomBytes(32).toString("hex");
  console.warn("⚠️ JWT_SECRET no definido — usando secreto efímero para esta sesión.");
}
if (!process.env.JWT_REFRESH_SECRET) {
  process.env.JWT_REFRESH_SECRET = crypto.randomBytes(32).toString("hex");
  console.warn("⚠️ JWT_REFRESH_SECRET no definido — usando secreto efímero para esta sesión.");
}
if (!process.env.SESSION_SECRET) {
  process.env.SESSION_SECRET = crypto.randomBytes(32).toString("hex");
  console.warn("⚠️ SESSION_SECRET no definido — usando secreto efímero para esta sesión.");
}
if (!process.env.FRONTEND_URL) {
  process.env.FRONTEND_URL = `http://localhost:${PORT}`;
}

const app = express();

// Detrás de Render/Heroku/Vercel o cualquier proxy inverso HTTPS
app.set("trust proxy", 1);

// ═══════════════════════════════════════════════════════════════════════
// SEGURIDAD — HELMET
// ═══════════════════════════════════════════════════════════════════════

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: false,
    frameguard: false,
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    hsts: isProduction
      ? { maxAge: 31536000, includeSubDomains: true, preload: true }
      : false,
    noSniff: true,
    xssFilter: true,
    hidePoweredBy: true,
  }),
);

// ═══════════════════════════════════════════════════════════════════════
// CORS — Lista blanca de orígenes permitidos
// ═══════════════════════════════════════════════════════════════════════

const normalizeOrigin = (value) => {
  try {
    return new URL(String(value || "").trim()).origin;
  } catch {
    return String(value || "").trim().replace(/\/+$/, "");
  }
};

const allowedOrigins = Array.from(
  new Set(
    [
      ...(process.env.CORS || "").split(","),
      ...(process.env.ALLOWED_ORIGINS || "").split(","),
      process.env.APP_URL,
      process.env.FRONTEND_URL,
      `http://localhost:${PORT}`,
      "http://localhost:3000",
      ...(isProduction
        ? []
        : ["http://localhost:5173", "http://localhost:5174"]),
    ]
      .filter((origen) => origen && String(origen).trim())
      .map(normalizeOrigin),
  ),
);

app.use(
  cors((req, callback) => {
    const rawOrigin = req.headers.origin;
    const baseOptions = {
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
    };

    // Peticiones same-origin sin Origin, herramientas CLI o navegación directa
    if (!rawOrigin) return callback(null, { ...baseOptions, origin: true });

    const normalizedOrigin = normalizeOrigin(rawOrigin);
    if (allowedOrigins.includes(normalizedOrigin)) {
      return callback(null, { ...baseOptions, origin: true });
    }

    // Permitir peticiones del mismo host (incluye subdominios *.us-west2.run.app y dominios propios)
    try {
      const originHost = new URL(normalizedOrigin).host.toLowerCase();
      const forwardedHost = String(req.headers["x-forwarded-host"] || "")
        .split(",")[0]
        .trim()
        .toLowerCase();
      const requestHost = String(req.headers.host || "").trim().toLowerCase();
      if (originHost && (originHost === forwardedHost || originHost === requestHost)) {
        return callback(null, { ...baseOptions, origin: true });
      }
    } catch {
      // Origen malformado — se rechaza abajo
    }

    if (!isProduction && /^https?:\/\/localhost:\d+$/i.test(normalizedOrigin)) {
      return callback(null, { ...baseOptions, origin: true });
    }

    return callback(new Error("No permitido por CORS"));
  }),
);

// ═══════════════════════════════════════════════════════════════════════
// PARSEO Y SANITIZACIÓN
// ═══════════════════════════════════════════════════════════════════════

// Límite reducido a 5MB para imágenes Base64 (era 10MB)
app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true, limit: "5mb" }));
app.use(cookieParser());

// Sanitizar contra NoSQL injection (MongoDB operators en body/query/params)
app.use(sanitizeMongo);

// Sanitizar contra XSS en todos los campos de texto
app.use(sanitizeInputs);

// ═══════════════════════════════════════════════════════════════════════
// INICIO DEL SERVIDOR (SESIÓN, RUTAS, FRONTEND ESTÁTICO Y FALLBACKS)
// ═══════════════════════════════════════════════════════════════════════

const mountAppAndListen = async () => {
  const dbConnected = await connectDB();

  // Sesiones y Passport (Google OAuth)
  const sessionOptions = {
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: isProduction,
      httpOnly: true,
      maxAge: 24 * 60 * 60 * 1000,
      sameSite: isProduction ? "none" : "lax",
      path: "/",
    },
  };

  if (dbConnected && process.env.MONGO) {
    sessionOptions.store = MongoStore.create({
      mongoUrl: process.env.MONGO,
      collectionName: "sesiones",
      ttl: 24 * 60 * 60,
    });
  } else {
    console.warn("⚠️ Sesiones en memoria activas (MongoDB desconectado).");
  }

  app.use(session(sessionOptions));
  app.use(passport.initialize());
  app.use(passport.session());

  // Health check — sin rate limit
  app.get("/health", (req, res) => {
    res.json({
      success: true,
      status: "healthy",
      database: mongoose.connection.readyState === 1 ? "connected" : "offline",
      uptime: process.uptime(),
      environment: process.env.NODE_ENV || "development",
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/api", (req, res) => {
    res.json({
      success: true,
      message: "🗳️ API del Sistema de Votaciones Electrónicas",
      version: "3.1.0",
      status: "online",
      database: mongoose.connection.readyState === 1 ? "connected" : "offline",
      timestamp: new Date().toISOString(),
    });
  });

  // Callback oficial de Google OAuth (popup iframe-safe) — con y sin barra final
  app.get(["/auth/callback", "/auth/callback/"], handleGoogleOAuthCallback);

  // Rate limiting global en /api/
  app.use("/api/", apiLimiter);

  // Respuestas seguras cuando MongoDB está desconectado
  app.use("/api", async (req, res, next) => {
    if (mongoose.connection.readyState === 1) return next();

    if (req.method === "GET" && req.path === "/public/location") {
      return next();
    }

    if (req.method === "GET" && req.path === "/public/stats") {
      return res.json({
        success: true,
        data: {
          totalVotos: 0,
          totalCiudadanos: 0,
          totalCandidatos: 0,
          eleccionesActivas: 0,
          participacion: 0,
          totalCiudadanosQueVotaron: 0,
        },
      });
    }

    if (req.method === "GET" && req.path === "/public/candidatos") {
      const queryPais =
        typeof req.query.pais === "string" ? req.query.pais.trim() : "";
      const queryTz =
        typeof req.query.tz === "string" ? req.query.tz.trim() : "";
      const detected = queryPais
        ? { country: queryPais, isoCode: null, source: "query" }
        : await detectCountryFromRequest(req, queryTz);

      return res.json({
        success: true,
        paisAplicado: detected.country,
        isoCode: detected.isoCode,
        source: detected.source,
        total: 0,
        data: [],
      });
    }

    if (req.method === "GET" && req.path === "/encuestas/resultados") {
      return res.json({
        success: true,
        data: { total: 0, resultados: [] },
      });
    }

    if (
      req.path === "/auth/google" ||
      req.path === "/auth/google/callback" ||
      req.path === "/auth/google/url" ||
      req.path === "/auth/google/status" ||
      req.path === "/auth/verify-google-email"
    ) {
      return next();
    }

    if (req.method === "GET") {
      return res.json({
        success: true,
        data: req.path.endsWith("s") || req.path.endsWith("s/") ? [] : null,
        message: "Base de datos desconectada temporalmente.",
      });
    }

    return res.status(503).json({
      success: false,
      message: "Servicio temporalmente no disponible (base de datos desconectada).",
      error: "DATABASE_OFFLINE",
    });
  });

  // Rutas públicas (con rate limit moderado)
  app.use("/api/public", publicLimiter, publicRoutes);
  app.use("/api/encuestas", publicLimiter, encuestasRoutes);

  // Rutas de auth (con rate limits estrictos en login y registro)
  app.use("/api/auth/login", loginLimiter);
  app.use("/api/auth/register", registerLimiter);
  app.use("/api/auth", authRoutes);

  // Votos (rate limit muy estricto)
  app.use("/api/votos", voteLimiter, votosRoutes);
  // Rutas protegidas
  app.use("/api/approval", approvalRoutes);
  app.use("/api/notificaciones", notificacionesRoutes);
  app.use("/api/profile", profileRoutes);
  app.use("/api/candidatos", candidatosRoutes);
  app.use("/api/ciudadanos", ciudadanosRoutes);
  app.use("/api/elecciones", eleccionesRoutes);
  app.use("/api/estadisticas", estadisticasRoutes);
  app.use("/api/paises", paisesRoutes);
  app.use("/api/tipos-elecciones", tiposEleccionesRoutes);
  app.use("/api/usuarios", usuariosRoutes);

  // 404 solo para rutas /api no encontradas
  app.use("/api", (req, res) => {
    res.status(404).json({
      success: false,
      message: "Ruta no encontrada",
      error: "NOT_FOUND",
    });
  });

  // Servir frontend compilado (Vite dist)
  if (fs.existsSync(FRONTEND_DIST)) {
    app.use(express.static(FRONTEND_DIST));
    app.get("*", (req, res) => {
      res.sendFile(path.join(FRONTEND_DIST, "index.html"));
    });
  } else {
    app.get("/", (req, res) => {
      res.json({
        success: true,
        message: "🗳️ API del Sistema de Votaciones Electrónicas",
        version: "3.1.0",
        status: "online",
      });
    });
  }

  // Manejo global de errores
  app.use((err, req, res, _next) => {
    if (!isProduction) {
      console.error("ERROR:", err.message);
    }

    if (
      err.name === "MongooseError" ||
      err.name === "MongoNetworkError" ||
      (typeof err.message === "string" &&
        (err.message.includes("buffering timed out") ||
          err.message.includes("Client must be connected")))
    ) {
      console.warn("⚠️ Database offline — returning mock empty response");
      if (req.method === "GET") {
        return res.json(req.path.endsWith("s") || req.path.endsWith("s/") ? [] : {});
      }
      return res
        .status(503)
        .json({ error: "Service temporarily unavailable (database offline)" });
    }

    if (err.name === "MongoServerError" && err.code === 11000) {
      return res.status(400).json({
        success: false,
        message: "Ya existe un registro con esos datos.",
        error: "DUPLICATE_KEY",
      });
    }

    if (err.name === "ValidationError") {
      const messages = Object.values(err.errors).map((e) => e.message);
      return res.status(400).json({
        success: false,
        message: "Error de validación",
        errors: messages,
      });
    }

    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({
        success: false,
        message: "Token inválido.",
        error: "INVALID_TOKEN",
      });
    }

    if (err.name === "TokenExpiredError") {
      return res.status(401).json({
        success: false,
        message: "Token expirado. Por favor inicia sesión nuevamente.",
        error: "EXPIRED_TOKEN",
      });
    }

    if (err.message === "No permitido por CORS") {
      return res.status(403).json({
        success: false,
        message: "Origen no permitido.",
        error: "CORS_ERROR",
      });
    }

    res.status(err.status || 500).json({
      success: false,
      message: isProduction ? "Error interno del servidor" : err.message,
      error: "INTERNAL_ERROR",
    });
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`\n🗳️  Sistema de Votaciones — http://0.0.0.0:${PORT}`);
    console.log(`✅ Entorno: ${process.env.NODE_ENV || "development"}`);
    console.log(`✅ Base de datos: ${dbConnected ? "Conectada" : "Offline (fallback activo)"}`);
    console.log(`✅ Frontend estático: ${fs.existsSync(FRONTEND_DIST) ? FRONTEND_DIST : "No compilado"}\n`);
  });
};

mountAppAndListen().catch((error) => {
  console.error("❌ Error al iniciar el servidor:", error.message);
  process.exit(1);
});

// Manejo de señales
process.on("SIGINT", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));

process.on("unhandledRejection", (err) => {
  console.error("UNHANDLED REJECTION:", err.message);
  if (isProduction) process.exit(1);
});

process.on("uncaughtException", (err) => {
  console.error("UNCAUGHT EXCEPTION:", err.message);
  if (isProduction) process.exit(1);
});
