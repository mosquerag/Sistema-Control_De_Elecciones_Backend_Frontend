import Usuario from "../models/Usuario.js";
import Notificacion from "../models/Notificacion.js";
import Log from "../models/Log.js";
import { getAdminCountry, isGlobalAdmin, countryMismatch, normalizeCountry } from "../utils/countryScope.js";
const ensureSameCountryUser = (req, res, targetUser, action = "gestionar") => {
  if (!req.user || req.user.rol !== "admin" || isGlobalAdmin(req.user)) return true;
  const adminCountry = getAdminCountry(req.user);
  if (!adminCountry) {
    res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
    return false;
  }
  if (normalizeCountry(targetUser?.pais) !== normalizeCountry(adminCountry)) {
    countryMismatch(res, `No puedes ${action} usuarios de otro país.`);
    return false;
  }
  return true;
};


// ── Listado ───────────────────────────────────────────────────────────

export const obtenerPendientes = async (req, res) => {
  try {
    const { tipo = "todos", page = 1, limit = 20, pais } = req.query;
    const query = { estado: "pendiente_aprobacion" };

    if (tipo !== "todos") {
      query.rol = tipo;
    } else {
      query.rol = { $in: ["ciudadano", "candidato"] };
    }

    if (req.user?.rol === "admin" && !isGlobalAdmin(req.user)) {
      const adminCountry = getAdminCountry(req.user);
      if (!adminCountry) return res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
      query.pais = adminCountry;
    } else if (req.user?.rol === "admin" && isGlobalAdmin(req.user) && pais) {
      query.pais = String(pais).trim();
    }

    const skip = (Number(page) - 1) * Number(limit);
    const [usuarios, total] = await Promise.all([
      Usuario.find(query)
        .select("-password")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit)),
      Usuario.countDocuments(query),
    ]);

    return res.status(200).json({
      success: true,
      data: usuarios,
      pagination: {
        total,
        page: Number(page),
        limit: Number(limit),
        pages: Math.ceil(total / Number(limit)),
      },
    });
  } catch (error) {
    console.error("Error en obtenerPendientes:", error);
    return res.status(500).json({
      success: false,
      message: "Error al obtener usuarios pendientes.",
      error: "SERVER_ERROR",
    });
  }
};

const getCountryUserIds = async (adminCountry) => {
  const users = await Usuario.find({ pais: adminCountry }).select("_id");
  return users.map((u) => u._id);
};

const buildCountryNotifQuery = async (country) => {
  const ownerIds = await getCountryUserIds(country);
  return {
    $or: [
      { pais: country },
      { pais: { $in: [null, ""] }, idUsuario: { $in: ownerIds } },
      { pais: { $exists: false }, idUsuario: { $in: ownerIds } },
    ],
  };
};

const notifBelongsToCountry = async (notif, country) => {
  if (!notif) return false;
  if (notif.pais) return normalizeCountry(notif.pais) === normalizeCountry(country);
  const owner = await Usuario.findById(notif.idUsuario).select("pais");
  return normalizeCountry(owner?.pais) === normalizeCountry(country);
};

const ensureNotifAccess = async (req, res, notif, action = "gestionar esta notificación") => {
  if (isGlobalAdmin(req.user)) return true;
  const adminCountry = getAdminCountry(req.user);
  if (!adminCountry) {
    res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
    return false;
  }
  const ok = await notifBelongsToCountry(notif, adminCountry);
  if (!ok) {
    countryMismatch(res, `No puedes ${action} de otro país.`);
    return false;
  }
  return true;
};

export const obtenerNotificaciones = async (req, res) => {
  try {
    const { soloNoLeidas, pais } = req.query;
    const base = soloNoLeidas === "true" ? { visible: true, procesada: false } : {};
    let query = { ...base };

    if (req.user?.rol === "admin" && !isGlobalAdmin(req.user)) {
      const adminCountry = getAdminCountry(req.user);
      if (!adminCountry) return res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
      query = { $and: [base, await buildCountryNotifQuery(adminCountry)] };
    } else if (req.user?.rol === "admin" && isGlobalAdmin(req.user) && pais) {
      query = { $and: [base, await buildCountryNotifQuery(String(pais).trim())] };
    }

    const notificaciones = await Notificacion.find(query)
      .sort({ createdAt: -1 })
      .limit(50);

    return res.status(200).json({ success: true, data: notificaciones });
  } catch (error) {
    console.error("Error en obtenerNotificaciones:", error);
    return res.status(500).json({
      success: false,
      message: "Error al obtener notificaciones.",
      error: "SERVER_ERROR",
    });
  }
};

export const obtenerEstadisticasAprobacion = async (req, res) => {
  try {
    const scope = {};
    if (req.user?.rol === "admin" && !isGlobalAdmin(req.user)) {
      const adminCountry = getAdminCountry(req.user);
      if (!adminCountry) return res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
      scope.pais = adminCountry;
    } else if (req.user?.rol === "admin" && isGlobalAdmin(req.user) && req.query.pais) {
      scope.pais = String(req.query.pais).trim();
    }
    const [pendientes, aprobados, rechazados, bloqueados] = await Promise.all([
      Usuario.countDocuments({
        estado: "pendiente_aprobacion",
        rol: { $in: ["ciudadano", "candidato"] },
        ...scope,
      }),
      Usuario.countDocuments({ estado: "activo", ...scope }),
      Usuario.countDocuments({ estado: "rechazado", ...scope }),
      Usuario.countDocuments({ estado: "bloqueado", ...scope }),
    ]);

    return res.status(200).json({
      success: true,
      data: { usuarios: { pendientes, aprobados, rechazados, bloqueados } },
    });
  } catch (error) {
    console.error("Error en obtenerEstadisticasAprobacion:", error);
    return res.status(500).json({
      success: false,
      message: "Error al obtener estadísticas.",
      error: "SERVER_ERROR",
    });
  }
};

// ── Aprobación ────────────────────────────────────────────────────────

export const aprobarUsuario = async (req, res) => {
  try {
    const { id } = req.params;
    const existente = await Usuario.findById(id);
    if (!existente) {
      return res.status(404).json({ success: false, message: "Usuario no encontrado", error: "NOT_FOUND" });
    }
    if (req.user?.rol === "admin" && !isGlobalAdmin(req.user)) {
      const adminCountry = getAdminCountry(req.user);
      if (!adminCountry) return res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
      if (normalizeCountry(existente.pais) !== normalizeCountry(adminCountry)) {
        return countryMismatch(res, "No puedes aprobar usuarios de otro país.");
      }
    }

    const usuario = await Usuario.findByIdAndUpdate(
      id,
      {
        estado: "activo",
        activo: true,
        fechaAprobacion: new Date(),
        aprobadoPor: req.user._id,
        $push: {
          historicoEstados: {
            estado: "activo",
            fecha: new Date(),
            adminId: req.user._id,
          },
        },
      },
      { new: true },
    ).select("-password");

    if (!usuario) {
      return res.status(404).json({ success: false, message: "Usuario no encontrado", error: "NOT_FOUND" });
    }

    // Marcar notificaciones del usuario como procesadas
    await Notificacion.updateMany(
      { idUsuario: id },
      { procesada: true, visible: false },
    );

    return res.status(200).json({
      success: true,
      message: `Usuario ${usuario.nombre} aprobado exitosamente.`,
      data: usuario,
    });
  } catch (error) {
    console.error("❌ Error al aprobar usuario:", error);
    return res.status(500).json({
      success: false,
      message: "Error al aprobar usuario.",
      error: "SERVER_ERROR",
    });
  }
};

export const rechazarUsuario = async (req, res) => {
  try {
    const { id } = req.params;
    const { motivo = "No especificado" } = req.body;

    const usuario = await Usuario.findById(id);
    if (!usuario) {
      return res.status(404).json({ success: false, message: "Usuario no encontrado", error: "NOT_FOUND" });
    }
    if (!ensureSameCountryUser(req, res, usuario, "rechazar")) return;

    const datosUsuario = {
      nombre: usuario.nombre,
      cedula: usuario.cedula,
      email: usuario.email,
      rol: usuario.rol,
    };

    await Usuario.findByIdAndDelete(id);

    await Notificacion.deleteMany({ idUsuario: id }).catch(() => {});

    try {
      await Log.create({
        accion: "rechazar_usuario",
        tipoUsuario: "admin",
        idUsuario: req.user._id,
        detalles: {
          usuarioRechazado: datosUsuario,
          motivo,
          fechaRechazo: new Date(),
        },
        ipAddress: req.ip || "unknown",
        userAgent: req.headers["user-agent"] || "unknown",
        resultado: "exito",
        severidad: "warning",
      });
    } catch {
      // No fallar si el log falla
    }

    return res.status(200).json({
      success: true,
      message: `Usuario ${datosUsuario.nombre} rechazado y eliminado del sistema.`,
    });
  } catch (error) {
    console.error("Error al rechazar usuario:", error);
    return res.status(500).json({
      success: false,
      message: "Error al rechazar usuario.",
      error: "SERVER_ERROR",
    });
  }
};

// ── Bloqueo ───────────────────────────────────────────────────────────

export const bloquearUsuario = async (req, res) => {
  try {
    const { id } = req.params;
    const { motivo = "No especificado" } = req.body;

    const existente = await Usuario.findById(id);
    if (!existente) {
      return res.status(404).json({ success: false, message: "Usuario no encontrado", error: "NOT_FOUND" });
    }
    if (!ensureSameCountryUser(req, res, existente, "bloquear")) return;

    const usuario = await Usuario.findByIdAndUpdate(
      id,
      {
        estado: "bloqueado",
        activo: false,
        $push: {
          historicoEstados: {
            estado: "bloqueado",
            fecha: new Date(),
            adminId: req.user._id,
          },
        },
      },
      { new: true },
    ).select("-password");

    return res.status(200).json({
      success: true,
      message: `Usuario ${usuario.nombre} bloqueado.`,
      data: usuario,
    });
  } catch (error) {
    console.error("Error al bloquear usuario:", error);
    return res.status(500).json({
      success: false,
      message: "Error al bloquear usuario.",
      error: "SERVER_ERROR",
    });
  }
};

export const desbloquearUsuario = async (req, res) => {
  try {
    const { id } = req.params;
    const existente = await Usuario.findById(id);
    if (!existente) {
      return res.status(404).json({ success: false, message: "Usuario no encontrado", error: "NOT_FOUND" });
    }
    if (!ensureSameCountryUser(req, res, existente, "desbloquear")) return;

    const usuario = await Usuario.findByIdAndUpdate(
      id,
      {
        estado: "activo",
        activo: true,
        $push: {
          historicoEstados: { estado: "activo", fecha: new Date(), adminId: req.user._id },
        },
      },
      { new: true },
    ).select("-password");

    return res.status(200).json({ success: true, message: `Usuario ${usuario.nombre} desbloqueado.`, data: usuario });
  } catch (error) {
    console.error("Error al desbloquear usuario:", error);
    return res.status(500).json({ success: false, message: "Error al desbloquear usuario.", error: "SERVER_ERROR" });
  }
};

export const marcarNotificacionLeida = async (req, res) => {
  try {
    const existing = await Notificacion.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: "Notificación no encontrada", error: "NOT_FOUND" });
    }
    if (!(await ensureNotifAccess(req, res, existing, "gestionar notificaciones"))) return;
    const notif = await Notificacion.findByIdAndUpdate(req.params.id, { visible: false }, { new: true });
    return res.status(200).json({ success: true, data: notif });
  } catch (error) {
    console.error("Error al marcar notificación:", error);
    return res.status(500).json({
      success: false,
      message: "Error al marcar notificación.",
      error: "SERVER_ERROR",
    });
  }
};

export const procesarNotificacion = async (req, res) => {
  try {
    const { accion, motivo = "" } = req.body;
    const notif = await Notificacion.findById(req.params.id);

    if (!notif) {
      return res
        .status(404)
        .json({
          success: false,
          message: "Notificación no encontrada",
          error: "NOT_FOUND",
        });
    }

    if (!(await ensureNotifAccess(req, res, notif, "procesar notificaciones"))) return;

    const accionesValidas = ["aprobar", "rechazar", "bloquear"];
    if (!accionesValidas.includes(accion)) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Acción inválida",
          error: "INVALID_ACTION",
        });
    }

    // Delegar en los controladores correspondientes simulando req/res
    if (accion === "aprobar") {
      req.params.id = notif.idUsuario.toString();
      return aprobarUsuario(req, res);
    }
    if (accion === "rechazar") {
      req.params.id = notif.idUsuario.toString();
      req.body.motivo = motivo;
      return rechazarUsuario(req, res);
    }
    if (accion === "bloquear") {
      req.params.id = notif.idUsuario.toString();
      req.body.motivo = motivo;
      return bloquearUsuario(req, res);
    }
  } catch (error) {
    console.error("Error al procesar notificación:", error);
    return res.status(500).json({
      success: false,
      message: "Error al procesar notificación.",
      error: "SERVER_ERROR",
    });
  }
};


export default {
  obtenerPendientes,
  obtenerNotificaciones,
  aprobarUsuario,
  rechazarUsuario,
  bloquearUsuario,
  desbloquearUsuario,
  marcarNotificacionLeida,
  procesarNotificacion,
  obtenerEstadisticasAprobacion,
};