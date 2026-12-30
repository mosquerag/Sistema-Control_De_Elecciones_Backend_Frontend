import express from "express";
import { verifyToken } from "../middlewares/verifyToken.js";
import { esAdmin } from "../middlewares/roleMiddleware.js";
import Notificacion from "../models/Notificacion.js";
import Usuario from "../models/Usuario.js";
import Log from "../models/Log.js";
import { getAdminCountry, isGlobalAdmin, countryMismatch, normalizeCountry, sameCountry } from "../utils/countryScope.js";

const router = express.Router();

const getCountryUserIds = async (adminCountry) => {
  const users = await Usuario.find({ pais: adminCountry }).select("_id");
  return users.map((u) => u._id);
};

const getScopeCountry = (req, res) => {
  if (isGlobalAdmin(req.user)) {
    const q = String(req.query.pais || "").trim();
    return { ok: true, country: q || null, isGlobal: true };
  }
  const adminCountry = getAdminCountry(req.user);
  if (!adminCountry) {
    res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
    return { ok: false };
  }
  return { ok: true, country: adminCountry, isGlobal: false };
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
  if (notif.pais) return sameCountry(notif.pais, country);
  const owner = await Usuario.findById(notif.idUsuario).select("pais");
  return sameCountry(owner?.pais, country);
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

const ensureUserAccess = (req, res, targetUser, action = "gestionar") => {
  if (isGlobalAdmin(req.user)) return true;
  const adminCountry = getAdminCountry(req.user);
  if (!adminCountry) {
    res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
    return false;
  }
  if (!sameCountry(targetUser?.pais, adminCountry)) {
    countryMismatch(res, `No puedes ${action} usuarios de otro país.`);
    return false;
  }
  return true;
};

// GET /api/notificaciones
router.get("/", verifyToken, esAdmin, async (req, res) => {
  try {
    const scope = getScopeCountry(req, res);
    if (!scope.ok) return;
    const query = scope.country ? await buildCountryNotifQuery(scope.country) : {};
    const notificaciones = await Notificacion.find(query).sort({ createdAt: -1 }).limit(50);
    return res.json({ success: true, data: notificaciones });
  } catch (error) {
    console.error("Error al obtener notificaciones:", error.message);
    return res.status(500).json({ success: false, message: "Error al obtener notificaciones", error: "SERVER_ERROR" });
  }
});

// GET /api/notificaciones/no-leidas
router.get("/no-leidas", verifyToken, esAdmin, async (req, res) => {
  try {
    const scope = getScopeCountry(req, res);
    if (!scope.ok) return;
    const base = { visible: true, procesada: false };
    const query = scope.country ? { $and: [base, await buildCountryNotifQuery(scope.country)] } : base;
    const notificaciones = await Notificacion.find(query).sort({ createdAt: -1 });
    return res.json({ success: true, data: notificaciones });
  } catch (error) {
    console.error("Error al obtener notificaciones no leídas:", error.message);
    return res.status(500).json({ success: false, message: "Error al obtener notificaciones", error: "SERVER_ERROR" });
  }
});

// PATCH /api/notificaciones/:id/leer
router.patch("/:id/leer", verifyToken, esAdmin, async (req, res) => {
  try {
    const notif = await Notificacion.findById(req.params.id);
    if (!notif) return res.status(404).json({ success: false, message: "Notificación no encontrada", error: "NOT_FOUND" });
    if (!(await ensureNotifAccess(req, res, notif, "marcar como leída"))) return;
    const notificacion = await Notificacion.findByIdAndUpdate(req.params.id, { visible: false }, { new: true });
    return res.json({ success: true, data: notificacion });
  } catch (error) {
    console.error("Error al marcar notificación como leída:", error.message);
    return res.status(500).json({ success: false, message: "Error al marcar notificación", error: "SERVER_ERROR" });
  }
});

// POST /api/notificaciones/:id/aprobar
router.post("/:id/aprobar", verifyToken, esAdmin, async (req, res) => {
  try {
    const { idUsuario } = req.body;
    if (!idUsuario) return res.status(400).json({ success: false, message: "ID de usuario requerido", error: "MISSING_USER_ID" });

    const notif = await Notificacion.findById(req.params.id);
    if (!notif) return res.status(404).json({ success: false, message: "Notificación no encontrada", error: "NOT_FOUND" });
    if (!(await ensureNotifAccess(req, res, notif, "aprobar"))) return;
    if (String(notif.idUsuario) !== String(idUsuario)) {
      return res.status(400).json({ success: false, message: "La notificación no corresponde al usuario indicado.", error: "NOTIFICATION_USER_MISMATCH" });
    }

    const existente = await Usuario.findById(idUsuario);
    if (!existente) return res.status(404).json({ success: false, message: "Usuario no encontrado", error: "USER_NOT_FOUND" });
    if (!ensureUserAccess(req, res, existente, "aprobar")) return;

    const usuario = await Usuario.findByIdAndUpdate(
      idUsuario,
      { estado: "activo", activo: true, fechaAprobacion: new Date(), aprobadoPor: req.user.id || req.user._id },
      { new: true },
    ).select("-password");

    await Notificacion.updateMany({ idUsuario }, { procesada: true, visible: false, fechaProcesada: new Date(), procesadaPor: req.user._id || req.user.id, accionTomada: "aprobar" });
    return res.json({ success: true, message: `Usuario ${usuario.nombre} aprobado exitosamente`, data: usuario });
  } catch (error) {
    console.error("Error al aprobar usuario:", error.message);
    return res.status(500).json({ success: false, message: "Error al aprobar usuario", error: "SERVER_ERROR" });
  }
});

// PUT /api/notificaciones/:id/rechazar
router.put("/:id/rechazar", verifyToken, esAdmin, async (req, res) => {
  try {
    const { idUsuario } = req.body;
    if (!idUsuario) {
      return res.status(400).json({ success: false, message: "ID de usuario no proporcionado", error: "MISSING_USER_ID" });
    }

    const notif = await Notificacion.findById(req.params.id);
    if (!notif) return res.status(404).json({ success: false, message: "Notificación no encontrada", error: "NOT_FOUND" });
    if (!(await ensureNotifAccess(req, res, notif, "rechazar"))) return;
    if (String(notif.idUsuario) !== String(idUsuario)) {
      return res.status(400).json({ success: false, message: "La notificación no corresponde al usuario indicado.", error: "NOTIFICATION_USER_MISMATCH" });
    }

    const usuario = await Usuario.findById(idUsuario);
    if (!usuario) {
      return res.status(404).json({ success: false, message: "Usuario no encontrado", error: "USER_NOT_FOUND" });
    }
    if (!ensureUserAccess(req, res, usuario, "rechazar")) return;

    const datosUsuario = {
      id: usuario._id.toString(),
      nombre: usuario.nombre,
      cedula: usuario.cedula,
      email: usuario.email,
      rol: usuario.rol,
      pais: usuario.pais || null,
    };

    await Usuario.findByIdAndDelete(idUsuario);

    try {
      await Log.create({
        accion: "rechazar_usuario_notificacion",
        tipoUsuario: "admin",
        idUsuario: req.user?._id || req.user?.id,
        detalles: { usuarioRechazado: datosUsuario, viaNotificacion: true, fechaRechazo: new Date() },
        ipAddress: req.ip || "unknown",
        userAgent: req.headers["user-agent"] || "unknown",
        resultado: "exito",
        severidad: "warning",
      });
    } catch {
      // No fallar si el log falla
    }

    await Notificacion.deleteMany({ idUsuario }).catch(() => {});
    return res.json({ success: true, message: `Usuario ${datosUsuario.nombre} rechazado y eliminado del sistema`, data: { usuarioEliminado: datosUsuario } });
  } catch (error) {
    console.error("Error al rechazar usuario:", error.message);
    return res.status(500).json({ success: false, message: "Error al rechazar usuario", error: "SERVER_ERROR" });
  }
});

export default router;
