import express from "express";
import { verifyToken } from "../middlewares/verifyToken.js";
import { esAdmin } from "../middlewares/roleMiddleware.js";
import Usuario from "../models/Usuario.js";
import { getAdminCountry, isGlobalAdmin, countryMismatch, normalizeCountry } from "../utils/countryScope.js";

const router = express.Router();

const adminCountryFilter = (req, res) => {
  if (isGlobalAdmin(req.user)) return {};
  const adminCountry = getAdminCountry(req.user);
  if (!adminCountry) {
    res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
    return null;
  }
  return { pais: adminCountry };
};

// GET /api/ciudadanos - Todos los ciudadanos
router.get("/", verifyToken, esAdmin, async (req, res) => {
  try {
    const scope = adminCountryFilter(req, res);
    if (!scope) return;
    const ciudadanos = await Usuario.find({ rol: "ciudadano", ...scope })
      .select("-password")
      .sort({ createdAt: -1 });
    return res.json({ success: true, total: ciudadanos.length, data: ciudadanos });
  } catch {
    return res.status(500).json({ success: false, message: "Error al obtener ciudadanos", error: "SERVER_ERROR" });
  }
});

// GET /api/ciudadanos/activos
router.get("/activos", verifyToken, esAdmin, async (req, res) => {
  try {
    const scope = adminCountryFilter(req, res);
    if (!scope) return;
    const ciudadanos = await Usuario.find({ rol: "ciudadano", estado: "activo", activo: true, ...scope })
      .select("-password")
      .sort({ createdAt: -1 });
    return res.json({ success: true, total: ciudadanos.length, data: ciudadanos });
  } catch {
    return res.status(500).json({ success: false, message: "Error al obtener ciudadanos activos", error: "SERVER_ERROR" });
  }
});

// GET /api/ciudadanos/pendientes
router.get("/pendientes", verifyToken, esAdmin, async (req, res) => {
  try {
    const scope = adminCountryFilter(req, res);
    if (!scope) return;
    const ciudadanos = await Usuario.find({ rol: "ciudadano", estado: "pendiente_aprobacion", ...scope })
      .select("-password")
      .sort({ createdAt: -1 });
    return res.json({ success: true, total: ciudadanos.length, data: ciudadanos });
  } catch {
    return res.status(500).json({ success: false, message: "Error al obtener ciudadanos pendientes", error: "SERVER_ERROR" });
  }
});

// GET /api/ciudadanos/:id
router.get("/:id", verifyToken, esAdmin, async (req, res) => {
  try {
    const ciudadano = await Usuario.findOne({ _id: req.params.id, rol: "ciudadano" }).select("-password");
    if (!ciudadano) {
      return res.status(404).json({ success: false, message: "Ciudadano no encontrado", error: "NOT_FOUND" });
    }
    if (!isGlobalAdmin(req.user)) {
      const adminCountry = getAdminCountry(req.user);
      if (!adminCountry) return res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
      if (normalizeCountry(ciudadano.pais) !== normalizeCountry(adminCountry)) {
        return countryMismatch(res, "No puedes acceder a ciudadanos de otro país.");
      }
    }
    return res.json({ success: true, data: ciudadano });
  } catch {
    return res.status(500).json({ success: false, message: "Error al obtener ciudadano", error: "SERVER_ERROR" });
  }
});

export default router;
