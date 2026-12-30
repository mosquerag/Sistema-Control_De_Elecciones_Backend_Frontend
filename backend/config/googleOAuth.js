import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import { Country } from "country-state-city";
import Usuario from "../models/Usuario.js";
import Notificacion from "../models/Notificacion.js";
import {
  notificarRegistroGoogleAlUsuario,
  notificarLoginGoogleAlUsuario,
} from "../utils/mailer.js";
import dotenv from "dotenv";

dotenv.config();

let strategyRegistrada = false;

/**
 * Indica si la estratégia de Google está realmente disponible.
 * Permite arrancar el servidor sin credenciales y mostrar un error claro
 * en lugar de fallar con "OAuth2Strategy requires a clientID option".
 */
export const isGoogleOAuthConfigured = () => strategyRegistrada;

/**
 * Deriva el nombre del país a partir del "locale" que entrega Google
 * (ej. "es-DO", "en-US"). Es una aproximación, no una verificación real.
 */
const obtenerPaisDesdeLocale = (locale) => {
  if (!locale || typeof locale !== "string") return null;
  const partes = locale.split(/[-_]/);
  if (partes.length < 2) return null;

  const codigoPais = partes[1].toUpperCase();
  return Country.getCountryByCode(codigoPais)?.name || null;
};

/**
 * Valida el estado de una cuenta existente antes de permitir el acceso.
 * Las cuentas pendientes o bloqueadas nunca obtienen sesión.
 */
const verificarEstadoCuenta = (usuario) => {
  if (usuario.eliminado || !usuario.activo || usuario.estado === "bloqueado") {
    throw new Error("ACCOUNT_BLOCKED");
  }
  if (usuario.estado !== "activo") {
    throw new Error("ACCOUNT_PENDING");
  }
};

const vincularPerfilGoogle = async (usuario, { googleId, fotoPerfil, paisDetectado }) => {
  let cambios = false;

  if (!usuario.googleId) {
    usuario.googleId = googleId;
    usuario.esGoogleAuth = true;
    cambios = true;
  }
  if (fotoPerfil && !usuario.fotoPerfil) {
    usuario.fotoPerfil = fotoPerfil;
    cambios = true;
  }
  if (paisDetectado && !usuario.pais) {
    usuario.pais = paisDetectado;
    cambios = true;
  }
  if (cambios) await usuario.save();
};

const registrarUsuarioGoogleNuevo = async ({
  nombre,
  email,
  googleId,
  fotoPerfil,
  paisDetectado,
}) => {
  // Una cuenta nueva de Google jamás recibe rol admin ni estado activo:
  // siempre queda pendiente de aprobación y revisión de un administrador.
  const nuevoUsuario = new Usuario({
    nombre: nombre || email.split("@")[0],
    email,
    googleId,
    fotoPerfil,
    rol: "ciudadano",
    estado: "pendiente_aprobacion",
    activo: true,
    esGoogleAuth: true,
    pais: paisDetectado,
    perfilPendiente: true,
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
      idPais: nuevoUsuario.idPais || null,
      esGoogleAuth: true,
    },
    visible: true,
    procesada: false,
    prioridad: "media",
  });

  notificarRegistroGoogleAlUsuario(nuevoUsuario).catch((err) =>
    console.error("Error enviando correo de bienvenida:", err.message),
  );

  return nuevoUsuario;
};

const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_CALLBACK_URL } = process.env;

if (GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET && GOOGLE_CALLBACK_URL) {
  try {
    passport.use(
      new GoogleStrategy(
        {
          clientID: GOOGLE_CLIENT_ID,
          clientSecret: GOOGLE_CLIENT_SECRET,
          callbackURL: GOOGLE_CALLBACK_URL,
          passReqToCallback: true,
        },
        async (_req, _accessToken, _refreshToken, profile, done) => {
          try {
            const email = profile.emails?.[0]?.value?.toLowerCase();
            if (!email) return done(new Error("NO_EMAIL"), null);
            if (profile._json?.email_verified === false) {
              return done(new Error("EMAIL_NOT_VERIFIED"), null);
            }

            const googleId = profile.id;
            const nombre = profile.displayName;
            const fotoPerfil = profile.photos?.[0]?.value || null;
            const paisDetectado = obtenerPaisDesdeLocale(profile._json?.locale);

            // El rol NO se obtiene de req.query.state ni de ningún parámetro
            // del cliente: solo se respeta el rol ya existente en la BD.
            let usuario = await Usuario.findOne({ googleId });
            if (!usuario) usuario = await Usuario.findOne({ email });

            if (usuario) {
              verificarEstadoCuenta(usuario);
              await vincularPerfilGoogle(usuario, {
                googleId,
                fotoPerfil,
                paisDetectado,
              });
              notificarLoginGoogleAlUsuario(usuario).catch((err) =>
                console.error("Error enviando aviso de login:", err.message),
              );
              return done(null, usuario);
            }

            const nuevoUsuario = await registrarUsuarioGoogleNuevo({
              nombre,
              email,
              googleId,
              fotoPerfil,
              paisDetectado,
            });
            return done(null, nuevoUsuario);
          } catch (error) {
            return done(error, null);
          }
        },
      ),
    );
    strategyRegistrada = true;
  } catch (error) {
    console.error(
      "⚠️ No se pudo inicializar Google OAuth (continúa sin OAuth):",
      error.message,
    );
  }
} else {
  console.warn(
    "⚠️ Google OAuth deshabilitado: configura GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET y GOOGLE_CALLBACK_URL.",
  );
}

passport.serializeUser((usuario, done) => {
  done(null, usuario._id);
});

passport.deserializeUser(async (id, done) => {
  try {
    const usuario = await Usuario.findById(id).select("-password");
    if (!usuario || usuario.eliminado || !usuario.activo) {
      return done(null, false);
    }
    return done(null, usuario);
  } catch (error) {
    return done(error, null);
  }
});

export default passport;
