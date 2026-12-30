import TipoEleccion from "../models/TipoEleccion.js";
import {
  getAdminCountry,
  getCountryId,
  isGlobalAdmin,
  countryMismatch,
  normalizeCountry,
} from "../utils/countryScope.js";

const normalizePais = (value) => String(value || "").trim();

const escapeRegex = (value) => String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const regexPaisExacto = (value) => {
  const normalized = normalizeCountry(value);
  if (!normalized) return null;
  const variantes = {
    a: "[aáàäâã]",
    e: "[eéèëê]",
    i: "[iíìïî]",
    o: "[oóòöô]",
    u: "[uúùüû]",
    n: "[nñ]",
  };
  const patron = Array.from(normalized)
    .map((ch) => variantes[ch] || escapeRegex(ch))
    .join("");
  return new RegExp(`^${patron}$`, "i");
};

const buildCountryFilter = (countryName, countryId = null) => {
  const or = [];
  const rx = regexPaisExacto(countryName);
  if (rx) or.push({ pais: rx });
  const id = getCountryId(countryId);
  if (id && /^[a-f\d]{24}$/i.test(id)) or.push({ idPais: id });
  return or.length > 0 ? { $or: or } : null;
};

const matchesAdminCountry = (doc, adminCountry, adminCountryId = null) => {
  if (!doc) return false;
  const docPais = normalizeCountry(doc.pais);
  const adminPais = normalizeCountry(adminCountry);
  if (docPais && adminPais && docPais === adminPais) return true;
  const docId = getCountryId(doc.idPais);
  const adminId = getCountryId(adminCountryId);
  return Boolean(docId && adminId && docId === adminId);
};

const requireCountryForNonGlobal = (req, res) => {
  if (isGlobalAdmin(req.user)) return { ok: true, global: true, country: null, idPais: null };
  const country = getAdminCountry(req.user);
  const idPais = req.user?.idPais || null;
  if (!country && !idPais) {
    res.status(403).json({
      success: false,
      message: "Tu cuenta de administrador no tiene un país asignado.",
      error: "ADMIN_COUNTRY_REQUIRED",
    });
    return { ok: false };
  }
  return { ok: true, global: false, country, idPais };
};

export const createTipoEleccion = async (req, res) => {
  try {
    const scope = requireCountryForNonGlobal(req, res);
    if (!scope.ok) return;

    const nombre = String(req.body?.nombre || "").trim();
    const descripcion = req.body?.descripcion?.trim();
    const pais = scope.global ? normalizePais(req.body?.pais) : normalizePais(scope.country);
    const idPais = scope.global ? (req.body?.idPais || null) : (scope.idPais || null);

    if (!nombre || !pais) {
      return res.status(400).json({
        success: false,
        message: "Nombre y país son obligatorios.",
        error: "MISSING_FIELDS",
      });
    }

    const existeNombre = await TipoEleccion.findOne({
      nombre: { $regex: new RegExp(`^${escapeRegex(nombre)}$`, "i") },
      ...buildCountryFilter(pais, idPais),
    });
    if (existeNombre) {
      return res.status(400).json({
        success: false,
        message: `El tipo de elección "${nombre}" ya está registrado en ${pais}.`,
        error: "NOMBRE_EXISTS",
      });
    }

    const nuevo = new TipoEleccion({
      nombre,
      descripcion,
      pais,
      idPais,
      creadoPor: req.user?._id || null,
    });
    const saved = await nuevo.save();

    return res.status(201).json({
      success: true,
      message: "Tipo de elección creado exitosamente.",
      data: saved,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Ya existe un tipo de elección con ese nombre en este país.",
        error: "DUPLICATE_TIPO_ELECCION",
      });
    }
    return res.status(500).json({
      success: false,
      message: "Error al crear tipo de elección.",
      error: "SERVER_ERROR",
    });
  }
};

export const getTiposEleccion = async (req, res) => {
  try {
    const scope = requireCountryForNonGlobal(req, res);
    if (!scope.ok) return;

    let filtro = {};
    if (!scope.global) {
      const strict = buildCountryFilter(scope.country, scope.idPais);
      if (!strict) {
        return res.status(403).json({
          success: false,
          message: "Tu cuenta de administrador no tiene un país asignado.",
          error: "ADMIN_COUNTRY_REQUIRED",
        });
      }
      filtro = strict;
    } else if (req.query.pais || req.query.idPais) {
      const strict = buildCountryFilter(normalizePais(req.query.pais), req.query.idPais || null);
      filtro = strict || {};
    }

    const tipos = await TipoEleccion.find(filtro).sort({ nombre: 1 });
    return res.status(200).json({ success: true, total: tipos.length, data: tipos });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Error al obtener tipos de elección.",
      error: "SERVER_ERROR",
    });
  }
};

export const getTipoEleccionById = async (req, res) => {
  try {
    const scope = requireCountryForNonGlobal(req, res);
    if (!scope.ok) return;

    const tipo = await TipoEleccion.findById(req.params.id);
    if (!tipo) {
      return res.status(404).json({
        success: false,
        message: "Tipo de elección no encontrado",
        error: "NOT_FOUND",
      });
    }

    if (!scope.global && !matchesAdminCountry(tipo, scope.country, scope.idPais)) {
      return countryMismatch(res, "No puedes acceder a tipos de elección de otro país.");
    }

    return res.status(200).json({ success: true, data: tipo });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Error al obtener tipo de elección.",
      error: "SERVER_ERROR",
    });
  }
};

export const updateTipoEleccion = async (req, res) => {
  try {
    const scope = requireCountryForNonGlobal(req, res);
    if (!scope.ok) return;

    const actual = await TipoEleccion.findById(req.params.id);
    if (!actual) {
      return res.status(404).json({
        success: false,
        message: "Tipo de elección no encontrado",
        error: "NOT_FOUND",
      });
    }

    if (!scope.global && !matchesAdminCountry(actual, scope.country, scope.idPais)) {
      return countryMismatch(res, "No puedes modificar tipos de elección de otro país.");
    }

    const updates = { ...req.body };
    if (scope.global) {
      if (updates.pais !== undefined) updates.pais = normalizePais(updates.pais);
      if (updates.idPais === "") updates.idPais = null;
    } else {
      // Admin normal: país fijo, ignorar cualquier país/idPais enviado por el cliente.
      updates.pais = normalizePais(scope.country) || actual.pais;
      updates.idPais = scope.idPais || actual.idPais || null;
    }
    if (updates.nombre) updates.nombre = String(updates.nombre).trim();
    if (updates.descripcion !== undefined) updates.descripcion = updates.descripcion?.trim();
    delete updates.creadoPor;

    const tipo = await TipoEleccion.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true },
    );

    return res.status(200).json({
      success: true,
      message: "Tipo actualizado correctamente.",
      data: tipo,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Ya existe un tipo de elección con ese nombre en este país.",
        error: "DUPLICATE_TIPO_ELECCION",
      });
    }
    return res.status(500).json({
      success: false,
      message: "Error al actualizar tipo de elección.",
      error: "SERVER_ERROR",
    });
  }
};

export const deleteTipoEleccion = async (req, res) => {
  try {
    const scope = requireCountryForNonGlobal(req, res);
    if (!scope.ok) return;

    const actual = await TipoEleccion.findById(req.params.id);
    if (!actual) {
      return res.status(404).json({
        success: false,
        message: "Tipo de elección no encontrado",
        error: "NOT_FOUND",
      });
    }

    if (!scope.global && !matchesAdminCountry(actual, scope.country, scope.idPais)) {
      return countryMismatch(res, "No puedes eliminar tipos de elección de otro país.");
    }

    await TipoEleccion.findByIdAndDelete(req.params.id);
    return res.status(200).json({
      success: true,
      message: "Tipo de elección eliminado correctamente.",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Error al eliminar tipo de elección.",
      error: "SERVER_ERROR",
    });
  }
};

export const desactivarTipoEleccion = async (req, res) => {
  try {
    const scope = requireCountryForNonGlobal(req, res);
    if (!scope.ok) return;

    const actual = await TipoEleccion.findById(req.params.id);
    if (!actual) {
      return res.status(404).json({
        success: false,
        message: "Tipo de elección no encontrado",
        error: "NOT_FOUND",
      });
    }

    if (!scope.global && !matchesAdminCountry(actual, scope.country, scope.idPais)) {
      return countryMismatch(res, "No puedes modificar tipos de elección de otro país.");
    }

    const tipo = await TipoEleccion.findByIdAndUpdate(req.params.id, { activa: false }, { new: true });
    return res.status(200).json({
      success: true,
      message: "Tipo de elección desactivado correctamente.",
      data: tipo,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Error al desactivar tipo de elección.",
      error: "SERVER_ERROR",
    });
  }
};

export default {
  createTipoEleccion,
  getTiposEleccion,
  getTipoEleccionById,
  updateTipoEleccion,
  deleteTipoEleccion,
  desactivarTipoEleccion,
};
