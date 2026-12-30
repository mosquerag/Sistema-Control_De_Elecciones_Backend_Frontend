import Pais from "../models/Pais.js";
import {
  countryMismatch,
  isGlobalAdmin,
  normalizeCountry,
  requireAdminCountry,
} from "../utils/countryScope.js";

const canManagePais = (req, res, pais) => {
  if (isGlobalAdmin(req.user)) return true;
  const adminCountry = requireAdminCountry(req, res);
  if (!adminCountry) return false;
  if (normalizeCountry(pais?.nombre) !== normalizeCountry(adminCountry)) {
    countryMismatch(res, "No puedes gestionar países distintos al tuyo.");
    return false;
  }
  return true;
};

export const createPais = async (req, res) => {
  try {
    const { nombre } = req.body;
    if (!canManagePais(req, res, { nombre })) return;
    if (!nombre) {
      return res
        .status(400)
        .json({
          success: false,
          message: "El nombre es obligatorio",
          error: "MISSING_FIELDS",
        });
    }

    const existe = await Pais.findOne({
      nombre: { $regex: new RegExp(`^${nombre.trim()}$`, "i") },
    });
    if (existe) {
      return res
        .status(400)
        .json({
          success: false,
          message: `El país "${nombre}" ya está registrado.`,
          error: "PAIS_EXISTS",
        });
    }

    const nuevo = new Pais(req.body);
    const saved = await nuevo.save();
    return res
      .status(201)
      .json({
        success: true,
        message: "País creado correctamente.",
        data: saved,
      });
  } catch (error) {
    return res
      .status(500)
      .json({
        success: false,
        message: "Error al crear país.",
        error: "SERVER_ERROR",
      });
  }
};

export const getPaises = async (req, res) => {
  try {
    const paises = await Pais.find({ activa: true }).sort({ nombre: 1 });
    return res
      .status(200)
      .json({ success: true, total: paises.length, data: paises });
  } catch (error) {
    return res
      .status(500)
      .json({
        success: false,
        message: "Error al obtener países.",
        error: "SERVER_ERROR",
      });
  }
};

export const getPaisById = async (req, res) => {
  try {
    const pais = await Pais.findById(req.params.id);
    if (!pais) {
      return res
        .status(404)
        .json({
          success: false,
          message: "País no encontrado",
          error: "NOT_FOUND",
        });
    }
    if (req.user?.rol === "admin" && !canManagePais(req, res, pais)) return;
    return res.status(200).json({ success: true, data: pais });
  } catch (error) {
    return res
      .status(500)
      .json({
        success: false,
        message: "Error al obtener país.",
        error: "SERVER_ERROR",
      });
  }
};

export const updatePais = async (req, res) => {
  try {
    const actual = await Pais.findById(req.params.id);
    if (!actual) {
      return res
        .status(404)
        .json({
          success: false,
          message: "País no encontrado",
          error: "NOT_FOUND",
        });
    }
    if (!canManagePais(req, res, actual)) return;
    const permitidos = ["nombre", "codigo", "activa"];
    const cambios = Object.fromEntries(
      Object.entries(req.body).filter(([clave]) => permitidos.includes(clave)),
    );
    if (cambios.nombre && !canManagePais(req, res, { nombre: cambios.nombre })) return;
    const pais = await Pais.findByIdAndUpdate(
      req.params.id,
      { $set: cambios },
      { new: true, runValidators: true },
    );
    return res
      .status(200)
      .json({
        success: true,
        message: "País actualizado correctamente.",
        data: pais,
      });
  } catch (error) {
    return res
      .status(500)
      .json({
        success: false,
        message: "Error al actualizar país.",
        error: "SERVER_ERROR",
      });
  }
};

export const deletePais = async (req, res) => {
  try {
    const pais = await Pais.findById(req.params.id);
    if (!pais) {
      return res
        .status(404)
        .json({
          success: false,
          message: "País no encontrado",
          error: "NOT_FOUND",
        });
    }
    if (!canManagePais(req, res, pais)) return;
    await Pais.findByIdAndDelete(req.params.id);
    return res
      .status(200)
      .json({ success: true, message: "País eliminado correctamente." });
  } catch (error) {
    return res
      .status(500)
      .json({
        success: false,
        message: "Error al eliminar país.",
        error: "SERVER_ERROR",
      });
  }
};

export default {
  createPais,
  getPaises,
  getPaisById,
  updatePais,
  deletePais,
};