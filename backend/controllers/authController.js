import crypto from "node:crypto";
import Usuario from "../models/Usuario.js";
import Notificacion from "../models/Notificacion.js";
import Eleccion from "../models/Eleccion.js";
import Pais from "../models/Pais.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { construirErrorOAuthRedirect } from "../utils/oauthState.js";
import { normalizarCedula, validarCedula } from "../utils/cedula.js";
import { getAdminCountry, isGlobalAdmin, electionMatchesCountry } from "../utils/countryScope.js";

const isProduction = process.env.NODE_ENV === "production";

const generarPasswordTemporal = () =>
  `${crypto.randomBytes(12).toString("base64url")}Aa1#`;

const normalizarNombre = (valor) =>
  String(valor || "").trim().replace(/\s+/g, " ");

const normalizarEmail = (valor) =>
  String(valor || "").trim().toLowerCase();

const escaparRegex = (valor) =>
  String(valor).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const buscarNombreDuplicado = (nombre) => {
  const nombreNormalizado = normalizarNombre(nombre);
  const nombreRegex = escaparRegex(nombreNormalizado).replace(/\s+/g, "\\s+");
  return Usuario.findOne({
    nombre: { $regex: `^${nombreRegex}$`, $options: "i" },
  });
};

const ID_PAIS_VALIDO = /^[a-f\d]{24}$/i;

const normalizarNombrePais = (valor) =>
  String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

/**
 * Usa el idPais recibido solo si es un ObjectId válido; si no viene,
 * lo resuelve por nombre en la colección Pais (sin distinguir mayúsculas
 * ni acentos). Si no existe, devuelve null sin bloquear el registro.
 */
const resolverIdPais = async (idPais, pais) => {
  if (idPais && ID_PAIS_VALIDO.test(String(idPais))) return String(idPais);
  const nombreNormalizado = normalizarNombrePais(pais);
  if (!nombreNormalizado) return null;
  const paises = await Pais.find({}, { nombre: 1 }).lean();
  const coincidencia = paises.find(
    (p) => normalizarNombrePais(p.nombre) === nombreNormalizado,
  );
  return coincidencia ? String(coincidencia._id) : null;
};

const validarFechaNacimiento = (valor) => {
  if (!valor) return { ok: true, fecha: null, edad: null };

  const texto = String(valor).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto) && !(valor instanceof Date)) {
    return {
      ok: false,
      code: "INVALID_BIRTHDATE",
      message: "La fecha de nacimiento no tiene un formato válido.",
    };
  }

  let fecha;
  if (valor instanceof Date) {
    fecha = valor;
  } else {
    const [anio, mes, dia] = texto.split("-").map(Number);
    fecha = new Date(Date.UTC(anio, mes - 1, dia));
    if (
      fecha.getUTCFullYear() !== anio ||
      fecha.getUTCMonth() !== mes - 1 ||
      fecha.getUTCDate() !== dia
    ) {
      return {
        ok: false,
        code: "INVALID_BIRTHDATE",
        message: "La fecha de nacimiento no tiene un formato válido.",
      };
    }
  }

  if (Number.isNaN(fecha.getTime()) || fecha.getTime() > Date.now()) {
    return {
      ok: false,
      code: "INVALID_BIRTHDATE",
      message: "La fecha de nacimiento no tiene un formato válido.",
    };
  }

  const hoy = new Date();
  let edad = hoy.getUTCFullYear() - fecha.getUTCFullYear();
  const mes = hoy.getUTCMonth() - fecha.getUTCMonth();
  if (
    mes < 0 ||
    (mes === 0 && hoy.getUTCDate() < fecha.getUTCDate())
  ) {
    edad--;
  }

  if (edad < 18) {
    return {
      ok: false,
      code: "UNDERAGE",
      message: "Debes ser mayor de 18 años para registrarte.",
    };
  }

  return { ok: true, fecha, edad };
};

const enviarErrorDuplicado = (res, error) => {
  if (error?.code !== 11000) return null;

  const keyPattern = error.keyPattern || {};
  const keyValue = error.keyValue || {};
  let campo = Object.keys(keyPattern)[0] || Object.keys(keyValue)[0];

  if (campo === "cedula") {
    return res.status(409).json({
      success: false,
      code: "CEDULA_EXISTS",
      message: "Esta cédula ya está registrada.",
      field: "cedula",
    });
  }
  if (campo === "nombre") {
    return res.status(409).json({
      success: false,
      code: "NOMBRE_EXISTS",
      message: "Ya existe un usuario registrado con ese nombre.",
      field: "nombre",
    });
  }
  if (campo === "email") {
    return res.status(409).json({
      success: false,
      code: "EMAIL_EXISTS",
      message: "Este correo electrónico ya está registrado.",
      field: "email",
    });
  }
  if (campo === "googleId") {
    return res.status(409).json({
      success: false,
      code: "GOOGLE_ACCOUNT_EXISTS",
      message: "Esta cuenta de Google ya está registrada.",
      field: "email",
    });
  }
  return null;
};

/**
 * Genera un token de verificación para email (válido por 24 horas)
 */
// const generarTokenVerificacion = () =>
//   crypto.randomBytes(32).toString("hex");

/**
 * Genera access token JWT (15 minutos en producción, 24h en desarrollo)
 */
const generarAccessToken = (payload) =>
  jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: isProduction ? "15m" : "24h",
  });

/**
 * Genera refresh token JWT (7 días)
 */
const generarRefreshToken = (payload) =>
  jwt.sign(payload, process.env.JWT_REFRESH_SECRET, { expiresIn: "7d" });

/**
 * Configura cookie de acceso en la respuesta
 */
const setCookieToken = (res, token) => {
  res.cookie("access_token", token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
    maxAge: isProduction ? 15 * 60 * 1000 : 24 * 60 * 60 * 1000,
    path: "/",
  });
};

/**
 * Configura cookie httpOnly para el refresh token
 * Path restringido a /api/auth para que solo se envíe en esas rutas
 */
const setRefreshCookie = (res, token) => {
  res.cookie("refresh_token", token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 días
    path: "/api/auth",
  });
};

/**
 * Construye el objeto seguro del usuario (sin password)
 */
const buildUserResponse = (usuario) => ({
  _id: usuario._id,
  nombre: usuario.nombre,
  email: usuario.email,
  cedula: usuario.cedula,
  rol: usuario.rol,
  estado: usuario.estado,
  activo: usuario.activo,
  fotoPerfil: usuario.fotoPerfil,
  perfilPendiente: usuario.perfilPendiente || false,
  esGoogleAuth: usuario.esGoogleAuth || false,
  pais: usuario.pais,
  idEleccion: usuario.idEleccion,
  partido: usuario.partido,
  fechaNacimiento: usuario.fechaNacimiento,
  edad: usuario.edad,
  municipio: usuario.municipio,
  direccion: usuario.direccion,
  telefono: usuario.telefono,
  nacionalidad: usuario.nacionalidad,
});

/**
 * Registro público de administradores: la cuenta queda activa de inmediato,
 * sin aprobación previa ni notificación de nuevo registro.
 */
export const registerAdmin = async (req, res) => {
  try {
    const {
      nombre,
      cedula,
      email,
      password,
      telefono,
      municipio,
      direccion,
      fotoPerfil,
      fechaNacimiento,
      pais,
      idPais,
    } = req.body;

    const nombreNormalizado = normalizarNombre(nombre);
    const cedulaNormalizada = normalizarCedula(cedula);
    const emailNormalizado = normalizarEmail(email);

    if (!nombre || !cedula || !email || !password || !pais) {
      return res.status(400).json({
        success: false,
        message: "Nombre, cédula, email, contraseña y país son obligatorios.",
        error: "MISSING_FIELDS",
        code: "MISSING_FIELDS",
      });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalizado)) {
      return res.status(400).json({
        success: false,
        message: "Ingresa un email válido.",
        error: "INVALID_EMAIL",
        code: "INVALID_EMAIL",
        field: "email",
      });
    }
    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: "La contraseña debe tener al menos 8 caracteres.",
        error: "WEAK_PASSWORD",
        code: "WEAK_PASSWORD",
        field: "password",
      });
    }
    if (!validarCedula(cedulaNormalizada)) {
      return res.status(400).json({
        success: false,
        message: "La cédula debe tener exactamente 11 dígitos.",
        error: "INVALID_CEDULA",
        code: "INVALID_CEDULA",
        field: "cedula",
      });
    }
    const fechaValidada = validarFechaNacimiento(fechaNacimiento);
    if (!fechaValidada.ok) {
      return res.status(400).json({
        success: false,
        message: fechaValidada.message,
        error: fechaValidada.code,
        code: fechaValidada.code,
        field: "fechaNacimiento",
      });
    }

    const [existeCedula, existeNombre, existeEmail] = await Promise.all([
      Usuario.findOne({ cedula: cedulaNormalizada }),
      buscarNombreDuplicado(nombreNormalizado),
      Usuario.findOne({ email: emailNormalizado }),
    ]);
    if (existeCedula) {
      return res.status(400).json({
        success: false,
        message: "Esta cédula ya está registrada.",
        error: "CEDULA_EXISTS",
        code: "CEDULA_EXISTS",
        field: "cedula",
      });
    }
    if (existeNombre) {
      return res.status(409).json({
        success: false,
        message: "Ya existe un usuario registrado con ese nombre.",
        error: "NOMBRE_EXISTS",
        code: "NOMBRE_EXISTS",
        field: "nombre",
      });
    }
    if (existeEmail) {
      return res.status(400).json({
        success: false,
        message: "Este correo electrónico ya está registrado.",
        error: "EMAIL_EXISTS",
        code: "EMAIL_EXISTS",
        field: "email",
      });
    }

    const idPaisResuelto = await resolverIdPais(idPais, pais);
    const salt = await bcrypt.genSalt(12);
    const hashedPassword = await bcrypt.hash(password, salt);

    const nuevoAdmin = new Usuario({
      nombre: nombreNormalizado,
      email: emailNormalizado,
      cedula: cedulaNormalizada,
      password: hashedPassword,
      fotoPerfil: fotoPerfil || null,
      fechaNacimiento: fechaValidada.fecha,
      edad: fechaValidada.edad,
      telefono: telefono || null,
      municipio: municipio || null,
      direccion: direccion || null,
      pais: String(pais).trim(),
      idPais: idPaisResuelto,
      rol: "admin",
      estado: "activo",
      activo: true,
      esAdminFijo: false,
      fechaAprobacion: new Date(),
      perfilPendiente: false,
    });
    await nuevoAdmin.save();

    return res.status(201).json({
      success: true,
      message: `Cuenta de administrador "${nombreNormalizado}" creada y activa. Ya puedes iniciar sesión.`,
      data: { usuario: buildUserResponse(nuevoAdmin) },
    });
  } catch (error) {
    const duplicateResponse = enviarErrorDuplicado(res, error);
    if (duplicateResponse) return duplicateResponse;
    return res.status(500).json({
      success: false,
      message: "Error al registrar administrador.",
      error: "SERVER_ERROR",
    });
  }
};

export const registerCiudadano = async (req, res) => {
  try {
    const {
      nombre,
      cedula,
      email,
      password,
      fotoPerfil,
      fechaNacimiento,
      edad,
      telefono,
      municipio,
      direccion,
      nacionalidad,
      pais,
      idPais,
    } = req.body;

    const nombreNormalizado = normalizarNombre(nombre);
    const cedulaNormalizada = normalizarCedula(cedula);
    const emailNormalizado = normalizarEmail(email);

    if (!nombre || !cedula || !password || !pais) {
      return res.status(400).json({
        success: false,
        message: "Nombre, cédula, contraseña y país son obligatorios.",
        error: "MISSING_FIELDS",
        code: "MISSING_FIELDS",
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: "La contraseña debe tener al menos 8 caracteres.",
        error: "WEAK_PASSWORD",
        code: "WEAK_PASSWORD",
        field: "password",
      });
    }

    if (!validarCedula(cedulaNormalizada)) {
      return res.status(400).json({
        success: false,
        message: "La cédula debe tener exactamente 11 dígitos.",
        error: "INVALID_CEDULA",
        code: "INVALID_CEDULA",
        field: "cedula",
      });
    }
    const fechaValidada = validarFechaNacimiento(fechaNacimiento);
    if (!fechaValidada.ok) {
      return res.status(400).json({
        success: false,
        message: fechaValidada.message,
        error: fechaValidada.code,
        code: fechaValidada.code,
        field: "fechaNacimiento",
      });
    }

    const [existeCedula, existeNombre, existeEmail] = await Promise.all([
      Usuario.findOne({ cedula: cedulaNormalizada }),
      buscarNombreDuplicado(nombreNormalizado),
      emailNormalizado
        ? Usuario.findOne({ email: emailNormalizado })
        : Promise.resolve(null),
    ]);
    if (existeCedula) {
      return res.status(400).json({
        success: false,
        message: "Esta cédula ya está registrada.",
        error: "CEDULA_EXISTS",
        code: "CEDULA_EXISTS",
        field: "cedula",
      });
    }
    if (existeNombre) {
      return res.status(409).json({
        success: false,
        message: "Ya existe un usuario registrado con ese nombre.",
        error: "NOMBRE_EXISTS",
        code: "NOMBRE_EXISTS",
        field: "nombre",
      });
    }
    if (existeEmail) {
      return res.status(409).json({
        success: false,
        message: "Este correo electrónico ya está registrado.",
        error: "EMAIL_EXISTS",
        code: "EMAIL_EXISTS",
        field: "email",
      });
    }

    const idPaisResuelto = await resolverIdPais(idPais, pais);

    const ciudadanoData = {
      nombre: nombreNormalizado,
      cedula: cedulaNormalizada,
      rol: "ciudadano",
      estado: "pendiente_aprobacion",
      fechaNacimiento: fechaValidada.fecha,
      edad: fechaValidada.edad,
      nacionalidad: nacionalidad || null,
      telefono: telefono || null,
      municipio: municipio || null,
      direccion: direccion || null,
      pais: String(pais).trim(),
      idPais: idPaisResuelto,
    };

    if (emailNormalizado) ciudadanoData.email = emailNormalizado;
    if (fotoPerfil) ciudadanoData.fotoPerfil = fotoPerfil;


    const salt = await bcrypt.genSalt(12);
    ciudadanoData.password = await bcrypt.hash(password, salt);

    const nuevoCiudadano = new Usuario(ciudadanoData);
    await nuevoCiudadano.save();

    // Notificar a admins
    await Notificacion.create({
      tipo: "nuevo_registro",
      tipoUsuario: "ciudadano",
      idUsuario: nuevoCiudadano._id,
      pais: nuevoCiudadano.pais || null,
      idPais: nuevoCiudadano.idPais || null,
      mensaje: `Nuevo ciudadano registrado: ${nombre}`,
      datos: { nombre, cedula, email, rol: "ciudadano", pais: nuevoCiudadano.pais || null, idPais: nuevoCiudadano.idPais || null },
      visible: true,
      procesada: false,
      prioridad: "media",
    });

    return res.status(201).json({
      success: true,
      message:
        "Registro exitoso. Tu cuenta está pendiente de aprobación por un administrador.",
    });
  } catch (error) {
    const duplicateResponse = enviarErrorDuplicado(res, error);
    if (duplicateResponse) return duplicateResponse;
    return res.status(500).json({
      success: false,
      message: "Error al registrar ciudadano.",
      error: "SERVER_ERROR",
    });
  }
};

export const registerCandidato = async (req, res) => {
  try {
    const {
      nombre,
      cedula,
      email,
      password,
      partido,
      propuestas,
      idEleccion,
      fotoPerfil,
      fechaNacimiento,
      municipio,
      pais,
      idPais,
    } = req.body;
    const nombreNormalizado = normalizarNombre(nombre);
    const cedulaNormalizada = normalizarCedula(cedula);
    const emailNormalizado = normalizarEmail(email);

    if (
      !nombre ||
      !cedula ||
      !partido ||
      !propuestas ||
      !idEleccion ||
      !password ||
      !pais
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Nombre, cédula, partido, propuestas, elección y contraseña son obligatorios.",
        error: "MISSING_FIELDS",
        code: "MISSING_FIELDS",
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: "La contraseña debe tener al menos 8 caracteres.",
        error: "WEAK_PASSWORD",
        code: "WEAK_PASSWORD",
        field: "password",
      });
    }

    const idPaisResuelto = await resolverIdPais(idPais, pais);

    const eleccion = await Eleccion.findById(idEleccion);
    if (!eleccion) {
      return res.status(404).json({
        success: false,
        message: "La elección seleccionada no existe.",
        error: "ELECTION_NOT_FOUND",
      });
    }
    if (!electionMatchesCountry(eleccion, pais, idPaisResuelto)) {
      return res.status(400).json({
        success: false,
        message: "La elección seleccionada no pertenece al país del candidato.",
        error: "COUNTRY_MISMATCH",
      });
    }
    if (!eleccion.permiteParticipar(pais)) {
      return res.status(400).json({
        success: false,
        message: "El país del candidato no está habilitado para esta elección.",
        error: "COUNTRY_NOT_ELIGIBLE",
      });
    }

    if (!validarCedula(cedulaNormalizada)) {
      return res.status(400).json({
        success: false,
        message: "La cédula debe tener exactamente 11 dígitos.",
        error: "INVALID_CEDULA",
        code: "INVALID_CEDULA",
        field: "cedula",
      });
    }
    const fechaValidada = validarFechaNacimiento(fechaNacimiento);
    if (!fechaValidada.ok) {
      return res.status(400).json({
        success: false,
        message: fechaValidada.message,
        error: fechaValidada.code,
        code: fechaValidada.code,
        field: "fechaNacimiento",
      });
    }

    const [existeCedula, existeNombre, existeEmail] = await Promise.all([
      Usuario.findOne({ cedula: cedulaNormalizada }),
      buscarNombreDuplicado(nombreNormalizado),
      emailNormalizado
        ? Usuario.findOne({ email: emailNormalizado })
        : Promise.resolve(null),
    ]);
    if (existeCedula) {
      return res.status(400).json({
        success: false,
        message: "Esta cédula ya está registrada.",
        error: "CEDULA_EXISTS",
        code: "CEDULA_EXISTS",
        field: "cedula",
      });
    }
    if (existeNombre) {
      return res.status(409).json({
        success: false,
        message: "Ya existe un usuario registrado con ese nombre.",
        error: "NOMBRE_EXISTS",
        code: "NOMBRE_EXISTS",
        field: "nombre",
      });
    }
    if (existeEmail) {
      return res.status(409).json({
        success: false,
        message: "Este correo electrónico ya está registrado.",
        error: "EMAIL_EXISTS",
        code: "EMAIL_EXISTS",
        field: "email",
      });
    }

    const candidatoData = {
      nombre: nombreNormalizado,
      cedula: cedulaNormalizada,
      partido,
      propuestas,
      idEleccion,
      rol: "candidato",
      estado: "pendiente_aprobacion",
      fechaNacimiento: fechaValidada.fecha,
      edad: fechaValidada.edad,
      municipio: municipio || null,
      pais: String(pais).trim(),
      idPais: idPaisResuelto,
    };

    if (emailNormalizado) candidatoData.email = emailNormalizado;
    if (fotoPerfil) candidatoData.fotoPerfil = fotoPerfil;

    const salt = await bcrypt.genSalt(12);
    candidatoData.password = await bcrypt.hash(password, salt);

    const nuevoCandidato = new Usuario(candidatoData);
    await nuevoCandidato.save();

    await Notificacion.create({
      tipo: "nueva_postulacion",
      tipoUsuario: "candidato",
      idUsuario: nuevoCandidato._id,
      pais: nuevoCandidato.pais || null,
      idPais: nuevoCandidato.idPais || null,
      mensaje: `Nueva postulación de candidato: ${nombre}`,
      datos: { nombre, cedula, partido, idEleccion, email, pais: nuevoCandidato.pais || null, idPais: nuevoCandidato.idPais || null },
      visible: true,
      procesada: false,
      prioridad: "alta",
    });

    return res.status(201).json({
      success: true,
      message: "Postulación registrada exitosamente. Pendiente de aprobación.",
    });
  } catch (error) {
    const duplicateResponse = enviarErrorDuplicado(res, error);
    if (duplicateResponse) return duplicateResponse;
    return res.status(500).json({
      success: false,
      message: "Error al registrar candidato.",
      error: "SERVER_ERROR",
    });
  }
};


export const registerAdminByAdmin = async (req, res) => {
  try {
    const { nombre, email, cedula, password, fotoPerfil, fechaNacimiento, pais, idPais } = req.body;
    const paisAsignado = isGlobalAdmin(req.user) ? String(pais || "").trim() : (getAdminCountry(req.user) || "");
    const nombreNormalizado = normalizarNombre(nombre);
    const cedulaNormalizada = normalizarCedula(cedula);
    const emailNormalizado = normalizarEmail(email);

    if (!nombre || !cedula || !email || !password || !paisAsignado) {
      return res.status(400).json({
        success: false,
        message: "Nombre, cédula, email, contraseña y país son obligatorios.",
        error: "MISSING_FIELDS",
        code: "MISSING_FIELDS",
      });
    }
    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: "La contraseña debe tener al menos 8 caracteres.",
        error: "WEAK_PASSWORD",
        code: "WEAK_PASSWORD",
        field: "password",
      });
    }
    if (!validarCedula(cedulaNormalizada)) {
      return res.status(400).json({
        success: false,
        message: "La cédula debe tener exactamente 11 dígitos.",
        error: "INVALID_CEDULA",
        code: "INVALID_CEDULA",
        field: "cedula",
      });
    }
    const fechaValidada = validarFechaNacimiento(fechaNacimiento);
    if (!fechaValidada.ok) {
      return res.status(400).json({
        success: false,
        message: fechaValidada.message,
        error: fechaValidada.code,
        code: fechaValidada.code,
        field: "fechaNacimiento",
      });
    }

    const [existeCedula, existeNombre, existeEmail] = await Promise.all([
      Usuario.findOne({ cedula: cedulaNormalizada }),
      buscarNombreDuplicado(nombreNormalizado),
      Usuario.findOne({ email: emailNormalizado }),
    ]);

    if (existeCedula) {
      return res.status(400).json({
        success: false,
        message: "Esta cédula ya está registrada.",
        error: "CEDULA_EXISTS",
        code: "CEDULA_EXISTS",
        field: "cedula",
      });
    }
    if (existeNombre) {
      return res.status(409).json({
        success: false,
        message: "Ya existe un usuario registrado con ese nombre.",
        error: "NOMBRE_EXISTS",
        code: "NOMBRE_EXISTS",
        field: "nombre",
      });
    }
    if (existeEmail) {
      return res.status(400).json({
        success: false,
        message: "Este correo electrónico ya está registrado.",
        error: "EMAIL_EXISTS",
        code: "EMAIL_EXISTS",
        field: "email",
      });
    }

    const idPaisResuelto = await resolverIdPais(idPais, paisAsignado);
    const salt = await bcrypt.genSalt(12);
    const hashedPassword = await bcrypt.hash(password, salt);

    const nuevoAdmin = new Usuario({
      nombre: nombreNormalizado,
      email: emailNormalizado,
      cedula: cedulaNormalizada,
      password: hashedPassword,
      fotoPerfil: fotoPerfil || null,
      fechaNacimiento: fechaValidada.fecha,
      edad: fechaValidada.edad,
      pais: paisAsignado,
      idPais: idPaisResuelto,
      rol: "admin",
      estado: "activo",
      activo: true,
      perfilPendiente: false,
    });

    await nuevoAdmin.save();

    return res.status(201).json({
      success: true,
      message: `Administrador "${nombre}" creado correctamente.`,
      data: { usuario: buildUserResponse(nuevoAdmin) },
    });
  } catch (error) {
    const duplicateResponse = enviarErrorDuplicado(res, error);
    if (duplicateResponse) return duplicateResponse;
    return res.status(500).json({
      success: false,
      message: "Error al crear administrador.",
      error: "SERVER_ERROR",
    });
  }
};

export const registerCiudadanoByAdmin = async (req, res) => {
  try {
    const { nombre, cedula, fechaNacimiento, password, pais, idPais, email, fotoPerfil } = req.body;
    const paisAsignado = isGlobalAdmin(req.user) ? String(pais || "").trim() : (getAdminCountry(req.user) || "");
    const nombreNormalizado = normalizarNombre(nombre);
    const cedulaNormalizada = normalizarCedula(cedula);
    const emailNormalizado = normalizarEmail(email);

    if (!nombre || !cedula || !password || !paisAsignado) {
      return res.status(400).json({
        success: false,
        message: "Nombre, cédula, contraseña y país son obligatorios.",
        error: "MISSING_FIELDS",
        code: "MISSING_FIELDS",
      });
    }
    if (password.length < 8) {
      return res.status(400).json({ success: false, message: "La contraseña debe tener al menos 8 caracteres.", error: "WEAK_PASSWORD", code: "WEAK_PASSWORD", field: "password" });
    }
    if (!validarCedula(cedulaNormalizada)) {
      return res.status(400).json({ success: false, message: "La cédula debe tener exactamente 11 dígitos.", error: "INVALID_CEDULA", code: "INVALID_CEDULA", field: "cedula" });
    }
    const fechaValidada = validarFechaNacimiento(fechaNacimiento);
    if (!fechaValidada.ok) {
      return res.status(400).json({ success: false, message: fechaValidada.message, error: fechaValidada.code, code: fechaValidada.code, field: "fechaNacimiento" });
    }
    const [existeCedula, existeNombre, existeEmail] = await Promise.all([
      Usuario.findOne({ cedula: cedulaNormalizada }),
      buscarNombreDuplicado(nombreNormalizado),
      emailNormalizado ? Usuario.findOne({ email: emailNormalizado }) : Promise.resolve(null),
    ]);
    if (existeCedula) return res.status(400).json({ success: false, message: "Esta cédula ya está registrada.", error: "CEDULA_EXISTS", code: "CEDULA_EXISTS", field: "cedula" });
    if (existeNombre) return res.status(409).json({ success: false, message: "Ya existe un usuario registrado con ese nombre.", error: "NOMBRE_EXISTS", code: "NOMBRE_EXISTS", field: "nombre" });
    if (existeEmail) return res.status(409).json({ success: false, message: "Este correo electrónico ya está registrado.", error: "EMAIL_EXISTS", code: "EMAIL_EXISTS", field: "email" });

    const idPaisResuelto = await resolverIdPais(idPais, paisAsignado);
    const salt = await bcrypt.genSalt(12);
    const hashedPassword = await bcrypt.hash(password, salt);

    const nuevoCiudadano = new Usuario({
      nombre: nombreNormalizado,
      cedula: cedulaNormalizada,
      email: emailNormalizado || undefined,
      password: hashedPassword,
      fotoPerfil: fotoPerfil || null,
      fechaNacimiento: fechaValidada.fecha,
      edad: fechaValidada.edad,
      pais: paisAsignado,
      idPais: idPaisResuelto,
      rol: "ciudadano",
      estado: "activo",
      activo: true,
      perfilPendiente: false,
    });
    await nuevoCiudadano.save();
    return res.status(201).json({ success: true, message: `Ciudadano "${nombre}" creado correctamente.`, data: { usuario: buildUserResponse(nuevoCiudadano) } });
  } catch (error) {
    const duplicateResponse = enviarErrorDuplicado(res, error);
    if (duplicateResponse) return duplicateResponse;
    return res.status(500).json({ success: false, message: "Error al crear ciudadano.", error: "SERVER_ERROR" });
  }
};

export const registerCandidatoByAdmin = async (req, res) => {
  try {
    const { nombre, cedula, partido, idEleccion, fotoPerfil, propuestas, password, pais, idPais, email, fechaNacimiento } = req.body;
    const paisAsignado = isGlobalAdmin(req.user) ? String(pais || "").trim() : (getAdminCountry(req.user) || "");
    const nombreNormalizado = normalizarNombre(nombre);
    const cedulaNormalizada = normalizarCedula(cedula);
    const emailNormalizado = normalizarEmail(email);

    if (!nombre || !cedula || !partido || !propuestas || !idEleccion || !password || !paisAsignado) {
      return res.status(400).json({
        success: false,
        message: "Nombre, cédula, partido, propuestas, elección, contraseña y país son obligatorios.",
        error: "MISSING_FIELDS",
        code: "MISSING_FIELDS",
      });
    }
    if (password.length < 8) {
      return res.status(400).json({ success: false, message: "La contraseña debe tener al menos 8 caracteres.", error: "WEAK_PASSWORD", code: "WEAK_PASSWORD", field: "password" });
    }
    if (!validarCedula(cedulaNormalizada)) {
      return res.status(400).json({ success: false, message: "La cédula debe tener exactamente 11 dígitos.", error: "INVALID_CEDULA", code: "INVALID_CEDULA", field: "cedula" });
    }
    const fechaValidada = validarFechaNacimiento(fechaNacimiento);
    if (!fechaValidada.ok) {
      return res.status(400).json({ success: false, message: fechaValidada.message, error: fechaValidada.code, code: fechaValidada.code, field: "fechaNacimiento" });
    }
    const [existeCedula, existeNombre, existeEmail] = await Promise.all([
      Usuario.findOne({ cedula: cedulaNormalizada }),
      buscarNombreDuplicado(nombreNormalizado),
      emailNormalizado ? Usuario.findOne({ email: emailNormalizado }) : Promise.resolve(null),
    ]);
    if (existeCedula) return res.status(400).json({ success: false, message: "Esta cédula ya está registrada.", error: "CEDULA_EXISTS", code: "CEDULA_EXISTS", field: "cedula" });
    if (existeNombre) return res.status(409).json({ success: false, message: "Ya existe un usuario registrado con ese nombre.", error: "NOMBRE_EXISTS", code: "NOMBRE_EXISTS", field: "nombre" });
    if (existeEmail) return res.status(409).json({ success: false, message: "Este correo electrónico ya está registrado.", error: "EMAIL_EXISTS", code: "EMAIL_EXISTS", field: "email" });

    const eleccion = await Eleccion.findById(idEleccion);
    if (!eleccion) {
      return res.status(404).json({ success: false, message: "La elección seleccionada no existe.", error: "ELECTION_NOT_FOUND" });
    }
    const idPaisResuelto = await resolverIdPais(idPais, paisAsignado);
    if (!electionMatchesCountry(eleccion, paisAsignado, idPaisResuelto)) {
      return res.status(400).json({ success: false, message: "La elección seleccionada no pertenece al país del candidato.", error: "COUNTRY_MISMATCH" });
    }
    if (!eleccion.permiteParticipar(paisAsignado)) {
      return res.status(400).json({ success: false, message: "El país del candidato no está habilitado para esta elección.", error: "COUNTRY_NOT_ELIGIBLE" });
    }

    const salt = await bcrypt.genSalt(12);
    const hashedPassword = await bcrypt.hash(password, salt);

    const nuevoCandidato = new Usuario({
      nombre: nombreNormalizado,
      cedula: cedulaNormalizada,
      email: emailNormalizado || undefined,
      partido,
      propuestas,
      idEleccion,
      password: hashedPassword,
      fotoPerfil: fotoPerfil || null,
      fechaNacimiento: fechaValidada.fecha,
      edad: fechaValidada.edad,
      pais: paisAsignado,
      idPais: idPaisResuelto,
      rol: "candidato",
      estado: "activo",
      activo: true,
      perfilPendiente: false,
    });
    await nuevoCandidato.save();

    return res.status(201).json({ success: true, message: `Candidato "${nombre}" creado correctamente.`, data: { usuario: buildUserResponse(nuevoCandidato) } });
  } catch (error) {
    const duplicateResponse = enviarErrorDuplicado(res, error);
    if (duplicateResponse) return duplicateResponse;
    return res.status(500).json({ success: false, message: "Error al crear candidato.", error: "SERVER_ERROR" });
  }
};

export const loginAdmin = async (req, res) => {
  try {
    const { email, password } = req.body;
    const emailNormalizado = normalizarEmail(email);

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email y contraseña son obligatorios.",
        error: "MISSING_FIELDS",
        code: "MISSING_FIELDS",
        field: !email ? "email" : "password",
      });
    }

    const admin = await Usuario.findOne({ email: emailNormalizado, rol: "admin" });
    if (!admin) {
      return res.status(401).json({
        success: false,
        message: "Credenciales incorrectas.",
        error: "INVALID_CREDENTIALS",
        code: "INVALID_CREDENTIALS",
      });
    }

    const passwordCorrecto = await bcrypt.compare(password, admin.password);
    if (!passwordCorrecto) {
      return res.status(401).json({
        success: false,
        message: "Credenciales incorrectas.",
        error: "INVALID_CREDENTIALS",
        code: "INVALID_CREDENTIALS",
      });
    }

    if (admin.estado === "pendiente_aprobacion" || admin.estado === "pendiente") {
      return res.status(403).json({
        success: false,
        message: "Tu cuenta está pendiente de aprobación.",
        error: "PENDING_APPROVAL",
        code: "PENDING_APPROVAL",
      });
    }

    if (admin.estado === "rechazado") {
      return res.status(403).json({
        success: false,
        message: "Tu cuenta fue rechazada.",
        error: "ACCOUNT_REJECTED",
        code: "ACCOUNT_REJECTED",
      });
    }

    if (!admin.activo || admin.estado === "bloqueado") {
      return res.status(403).json({
        success: false,
        message:
          "Cuenta bloqueada o inactiva. Contacta al administrador principal.",
        error: "ACCOUNT_BLOCKED",
        code: "ACCOUNT_BLOCKED",
      });
    }

    const tokenPayload = { id: admin._id, rol: "admin", email: admin.email };
    const accessToken = generarAccessToken(tokenPayload);
    const refreshToken = generarRefreshToken(tokenPayload);

    setCookieToken(res, accessToken);
    setRefreshCookie(res, refreshToken);

    const usuario = buildUserResponse(admin);

    return res.status(200).json({
      success: true,
      message: "Inicio de sesión exitoso.",
      data: {
        usuario,
        accessToken,
        refreshToken,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Error al iniciar sesión.",
      error: "SERVER_ERROR",
      code: "SERVER_ERROR",
    });
  }
};

// LOGIN — CIUDADANO


export const loginCiudadano = async (req, res) => {
  try {
    const { cedula, password } = req.body;
    const cedulaNormalizada = normalizarCedula(cedula);

    if (!cedula || !password) {
      return res.status(400).json({
        success: false,
        message: "Cédula y contraseña son obligatorias.",
        error: "MISSING_FIELDS",
        code: "MISSING_FIELDS",
        field: !cedula ? "cedula" : "password",
      });
    }

    const ciudadano = await Usuario.findOne({ cedula: cedulaNormalizada, rol: "ciudadano" });
    if (!ciudadano || !ciudadano.password) {
      return res.status(401).json({
        success: false,
        message: "Credenciales incorrectas.",
        error: "INVALID_CREDENTIALS",
        code: "INVALID_CREDENTIALS",
      });
    }

    const passwordCorrecto = await bcrypt.compare(password, ciudadano.password);
    if (!passwordCorrecto) {
      return res.status(401).json({
        success: false,
        message: "Credenciales incorrectas.",
        error: "INVALID_CREDENTIALS",
        code: "INVALID_CREDENTIALS",
      });
    }

    if (ciudadano.estado === "pendiente_aprobacion" || ciudadano.estado === "pendiente") {
      return res.status(403).json({
        success: false,
        message: "Tu cuenta está pendiente de aprobación.",
        error: "PENDING_APPROVAL",
        code: "PENDING_APPROVAL",
      });
    }
    if (ciudadano.estado === "rechazado") {
      return res.status(403).json({
        success: false,
        message: "Tu cuenta fue rechazada.",
        error: "ACCOUNT_REJECTED",
        code: "ACCOUNT_REJECTED",
      });
    }

    if (!ciudadano.activo || ciudadano.estado === "bloqueado") {
      return res.status(403).json({
        success: false,
        message: "Cuenta bloqueada o inactiva. Contacta al administrador.",
        error: "ACCOUNT_BLOCKED",
        code: "ACCOUNT_BLOCKED",
      });
    }

    const tokenPayload = {
      id: ciudadano._id,
      rol: "ciudadano",
      cedula: ciudadano.cedula,
    };
    const accessToken = generarAccessToken(tokenPayload);
    const refreshToken = generarRefreshToken(tokenPayload);

    setCookieToken(res, accessToken);
    setRefreshCookie(res, refreshToken);

    const usuario = buildUserResponse(ciudadano);

    return res.status(200).json({
      success: true,
      message: "Inicio de sesión exitoso.",
      data: {
        usuario,
        accessToken,
        refreshToken,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Error al iniciar sesión.",
      error: "SERVER_ERROR",
      code: "SERVER_ERROR",
    });
  }
};



// GOOGLE OAUTH CALLBACK

export const loginCandidato = async (req, res) => {
  try {
    const { cedula, password } = req.body;
    const cedulaNormalizada = normalizarCedula(cedula);

    if (!cedula || !password) {
      return res.status(400).json({
        success: false,
        message: "Cédula y contraseña son obligatorias.",
        error: "MISSING_FIELDS",
        code: "MISSING_FIELDS",
        field: !cedula ? "cedula" : "password",
      });
    }

    const candidato = await Usuario.findOne({ cedula: cedulaNormalizada, rol: "candidato" });
    if (!candidato || !candidato.password) {
      return res.status(401).json({
        success: false,
        message: "Credenciales incorrectas.",
        error: "INVALID_CREDENTIALS",
        code: "INVALID_CREDENTIALS",
      });
    }

    const passwordCorrecto = await bcrypt.compare(password, candidato.password);
    if (!passwordCorrecto) {
      return res.status(401).json({
        success: false,
        message: "Credenciales incorrectas.",
        error: "INVALID_CREDENTIALS",
        code: "INVALID_CREDENTIALS",
      });
    }

    if (candidato.estado === "pendiente_aprobacion" || candidato.estado === "pendiente") {
      return res.status(403).json({
        success: false,
        message: "Tu cuenta está pendiente de aprobación.",
        error: "PENDING_APPROVAL",
        code: "PENDING_APPROVAL",
      });
    }
    if (candidato.estado === "rechazado") {
      return res.status(403).json({
        success: false,
        message: "Tu cuenta fue rechazada.",
        error: "ACCOUNT_REJECTED",
        code: "ACCOUNT_REJECTED",
      });
    }

    if (!candidato.activo || candidato.estado === "bloqueado") {
      return res.status(403).json({
        success: false,
        message: "Cuenta bloqueada o inactiva. Contacta al administrador.",
        error: "ACCOUNT_BLOCKED",
        code: "ACCOUNT_BLOCKED",
      });
    }

    const tokenPayload = {
      id: candidato._id,
      rol: "candidato",
      cedula: candidato.cedula,
    };
    const accessToken = generarAccessToken(tokenPayload);
    const refreshToken = generarRefreshToken(tokenPayload);

    setCookieToken(res, accessToken);
    setRefreshCookie(res, refreshToken);

    const usuario = buildUserResponse(candidato);

    return res.status(200).json({
      success: true,
      message: "Inicio de sesión exitoso.",
      data: {
        usuario,
        accessToken,
        refreshToken,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Error al iniciar sesión.",
      error: "SERVER_ERROR",
      code: "SERVER_ERROR",
    });
  }
};
// 
// GOOGLE OAUTH — CALLBACK Y COMPLETACIÓN DE PERFIL
// 

/**
 * Emite las cookies de sesión solo si la cuenta está aprobada y activa.
 * Las cuentas nuevas de Google quedan pendientes y no reciben tokens.
 */
export const googleCallback = (req, res) => {
  try {
    const usuario = req.user;
    if (!usuario) {
      return construirErrorOAuthRedirect(
        res,
        "oauth_failed",
        "No se pudo obtener la cuenta de Google.",
      );
    }

    if (usuario.eliminado || !usuario.activo || usuario.estado === "bloqueado") {
      return construirErrorOAuthRedirect(
        res,
        "account_blocked",
        "Tu cuenta está bloqueada o inactiva. Contacta al administrador.",
      );
    }

    if (usuario.estado !== "activo") {
      return construirErrorOAuthRedirect(
        res,
        "account_pending",
        "Tu cuenta está pendiente de aprobación por un administrador.",
      );
    }

    const tokenPayload = {
      id: usuario._id,
      rol: usuario.rol,
      email: usuario.email,
    };
    setCookieToken(res, generarAccessToken(tokenPayload));
    setRefreshCookie(res, generarRefreshToken(tokenPayload));

    // La cookie httpOnly ya autentica: el frontend confirma con /auth/verify-token
    const frontendUrl = (process.env.FRONTEND_URL || "http://localhost:5173").replace(
      /\/$/,
      "",
    );
    return res.redirect(`${frontendUrl}/auth/google/callback`);
  } catch (error) {
    console.error("Error en Google OAuth googleCallback:", error.message);
    return construirErrorOAuthRedirect(
      res,
      "server_error",
      "Ocurrió un error al procesar el inicio de sesión con Google.",
    );
  }
};

const CAMPOS_PERFIL_GOOGLE = [
  "nombre",
  "cedula",
  "telefono",
  "pais",
  "fechaNacimiento",
  "municipio",
  "direccion",
  "nacionalidad",
  "fotoPerfil",
];

/**
 * Completa los datos que Google no entrega para una cuenta OAuth.
 * Nunca permite modificar rol, estado, email ni banderas de administrador.
 */
export const googleRegister = async (req, res) => {
  try {
    const usuario = await Usuario.findById(req.user._id);
    if (!usuario || !usuario.esGoogleAuth) {
      return res.status(403).json({
        success: false,
        message: "Esta acción solo aplica a cuentas registradas con Google.",
        error: "GOOGLE_ACCOUNT_REQUIRED",
      });
    }

    if (usuario.estado !== "pendiente_aprobacion" && usuario.estado !== "activo") {
      return res.status(403).json({
        success: false,
        message: "Tu cuenta no permite completar el perfil en este momento.",
        error: "ACCOUNT_NOT_ELIGIBLE",
      });
    }

    const cambios = {};
    for (const campo of CAMPOS_PERFIL_GOOGLE) {
      if (req.body[campo] !== undefined && req.body[campo] !== "") {
        cambios[campo] = req.body[campo];
      }
    }

    if (!cambios.cedula) {
      return res.status(400).json({
        success: false,
        message: "La cédula es obligatoria para completar el perfil.",
        error: "MISSING_FIELDS",
      });
    }

    if (!/^\d{11}$/.test(String(cambios.cedula).trim())) {
      return res.status(400).json({
        success: false,
        message: "La cédula debe tener exactamente 11 dígitos.",
        error: "INVALID_CEDULA",
      });
    }
    cambios.cedula = String(cambios.cedula).trim();

    if (
      cambios.telefono &&
      !/^\+[1-9]\d{7,14}$/.test(String(cambios.telefono).trim())
    ) {
      return res.status(400).json({
        success: false,
        message: "El teléfono debe tener formato internacional válido.",
        error: "INVALID_PHONE",
      });
    }

    const existeCedula = await Usuario.findOne({
      cedula: cambios.cedula,
      _id: { $ne: usuario._id },
    });
    if (existeCedula) {
      return res.status(409).json({
        success: false,
        message: "La cédula ya está registrada.",
        error: "CEDULA_EXISTS",
      });
    }

    cambios.perfilPendiente = false;
    Object.assign(usuario, cambios);
    await usuario.save();

    if (usuario.estado === "pendiente_aprobacion") {
      const notificacionPendiente = await Notificacion.findOne({
        idUsuario: usuario._id,
        tipo: "nuevo_registro",
        procesada: false,
      });
      if (!notificacionPendiente) {
        await Notificacion.create({
          tipo: "nuevo_registro",
          tipoUsuario: usuario.rol,
          idUsuario: usuario._id,
          pais: usuario.pais || null,
          idPais: usuario.idPais || null,
          mensaje: `Registro con Google pendiente de aprobación: ${usuario.nombre}`,
          datos: {
            nombre: usuario.nombre,
            email: usuario.email,
            cedula: usuario.cedula,
            rol: usuario.rol,
            pais: usuario.pais || null,
            idPais: usuario.idPais || null,
            esGoogleAuth: true,
          },
          visible: true,
          procesada: false,
          prioridad: "media",
        });
      }
    }

    return res.status(200).json({
      success: true,
      message:
        usuario.estado === "activo"
          ? "Perfil completado correctamente."
          : "Perfil completado. Tu cuenta queda pendiente de aprobación por un administrador.",
      data: { usuario: buildUserResponse(usuario) },
    });
  } catch (error) {
    console.error("Error en googleRegister:", error.message);
    return res.status(500).json({
      success: false,
      message: "Error al completar el perfil de Google.",
      error: "SERVER_ERROR",
    });
  }
};

// �"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"�
// GESTIÓN DE SESIÓN
// �"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"��"�

export const logout = (req, res) => {
  res.clearCookie("access_token", {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
    path: "/",
  });

  res.clearCookie("refresh_token", {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
    path: "/api/auth",
  });

  res.clearCookie("reset_token", {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
    path: "/api/auth",
  });

  if (req.session) {
    return req.session.destroy(() =>
      res.status(200).json({
        success: true,
        message: "Sesión cerrada correctamente.",
      }),
    );
  }

  return res.status(200).json({
    success: true,
    message: "Sesión cerrada correctamente.",
  });
};

export const verifyToken = async (req, res) => {
  try {
    const usuario = await Usuario.findById(req.user._id).select("-password");
    if (!usuario) {
      return res.status(404).json({
        success: false,
        message: "Usuario no encontrado.",
        error: "USER_NOT_FOUND",
      });
    }

    return res.status(200).json({
      success: true,
      data: { usuario: buildUserResponse(usuario) },
    });
  } catch (error) {
    console.error("Error en verifyToken:", error);
    return res.status(500).json({
      success: false,
      message: "Error al verificar token.",
      error: "SERVER_ERROR",
    });
  }
};

export const refreshToken = async (req, res) => {

  try {
    const token = req.cookies?.refresh_token;

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Refresh token no proporcionado.",
        error: "NO_REFRESH_TOKEN",
      });
    }
    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
    } catch (err) {
      return res.status(401).json({
        success: false,
        message:
          err.name === "TokenExpiredError"
            ? "Sesión expirada. Por favor inicia sesión nuevamente."
            : "Token inválido.",
        error:
          err.name === "TokenExpiredError"
            ? "REFRESH_EXPIRED"
            : "INVALID_REFRESH",
      });
    }

    const usuario = await Usuario.findById(decoded.id).select("-password");
    if (
      !usuario ||
      !usuario.activo ||
      usuario.eliminado ||
      usuario.estado === "bloqueado" ||
      usuario.estado === "rechazado"
    ) {
      res.clearCookie("refresh_token", {
        httpOnly: true,
        secure: isProduction,
        sameSite: isProduction ? "none" : "lax",
        path: "/api/auth",
      });
      return res.status(401).json({
        success: false,
        message: "Usuario no válido.",
        error: "INVALID_USER",
      });
    }

    const tokenPayload = {
      id: usuario._id,
      rol: usuario.rol,
      email: usuario.email,
    };
    const newAccessToken = generarAccessToken(tokenPayload);

    setCookieToken(res, newAccessToken);

    return res.status(200).json({
      success: true,
      data: { accessToken: newAccessToken },
    });
  } catch (error) {
    console.error("Error en refreshToken:", error);
    return res.status(500).json({
      success: false,
      message: "Error al renovar token.",
      error: "SERVER_ERROR",
    });
  }
};

export const cambiarPassword = async (req, res) => {
  try {
    const { passwordActual, passwordNuevo } = req.body;

    if (!passwordActual || !passwordNuevo) {
      return res.status(400).json({
        success: false,
        message: "Contraseña actual y nueva son obligatorias.",
        error: "MISSING_FIELDS",
      });
    }

    if (passwordNuevo.length < 8 || passwordNuevo.length > 128) {
      return res.status(400).json({
        success: false,
        message: "La nueva contraseña debe tener entre 8 y 128 caracteres.",
        error: "PASSWORD_TOO_SHORT",
      });
    }

    const usuario = await Usuario.findById(req.user._id);
    if (!usuario) {
      return res.status(404).json({
        success: false,
        message: "Usuario no encontrado.",
        error: "USER_NOT_FOUND",
      });
    }

    if (usuario.esGoogleAuth) {
      return res.status(400).json({
        success: false,
        message: "Los usuarios de Google no pueden cambiar su contraseña aquí.",
        error: "GOOGLE_AUTH_USER",
      });
    }

    const passwordValido = await bcrypt.compare(
      passwordActual,
      usuario.password,
    );
    if (!passwordValido) {
      return res.status(401).json({
        success: false,
        message: "La contraseña actual es incorrecta.",
        error: "INVALID_PASSWORD",
      });
    }

    const salt = await bcrypt.genSalt(12);
    usuario.password = await bcrypt.hash(passwordNuevo, salt);

    // Si tenía perfil pendiente por ser creado por admin, marcar como completado
    if (usuario.perfilPendiente) {
      usuario.perfilPendiente = false;
    }

    await usuario.save();

    return res.status(200).json({
      success: true,
      message: "Contraseña actualizada exitosamente.",
    });
  } catch (error) {
    console.error("Error en cambiarPassword:", error);
    return res.status(500).json({
      success: false,
      message: "Error al cambiar contraseña.",
      error: "SERVER_ERROR",
    });
  }
};
export default {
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
  verifyToken,
  refreshToken,
  cambiarPassword,
};

