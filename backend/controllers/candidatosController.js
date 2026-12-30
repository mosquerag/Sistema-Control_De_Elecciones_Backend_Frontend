import Usuario from "../models/Usuario.js";
import Voto from "../models/Voto.js";
import Eleccion from "../models/Eleccion.js";
import {
  getAdminCountry,
  getCountryId,
  isGlobalAdmin,
  countryMismatch,
  normalizeCountry,
  electionMatchesCountry,
} from "../utils/countryScope.js";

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

const matchesCountry = (doc, countryName, countryId = null) => {
  if (!doc) return false;
  const docPais = normalizeCountry(doc.pais);
  const targetPais = normalizeCountry(countryName);
  if (docPais && targetPais && docPais === targetPais) return true;
  const docId = getCountryId(doc.idPais);
  const targetId = getCountryId(countryId);
  return Boolean(docId && targetId && docId === targetId);
};

const ensureAdminCountry = (req, res) => {
  if (isGlobalAdmin(req.user)) return { ok: true, country: null, idPais: null, global: true };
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
  return { ok: true, country, idPais, global: false };
};

export const getCandidatos = async (req, res) => {
  try {
    const filtro = { rol: "candidato", activo: true };

    if (req.user?.rol === "admin") {
      const scope = ensureAdminCountry(req, res);
      if (!scope.ok) return;
      if (!scope.global) {
        const countryFilter = buildCountryFilter(scope.country, scope.idPais);
        if (!countryFilter) {
          return res.status(403).json({
            success: false,
            message: "Tu cuenta de administrador no tiene un país asignado.",
            error: "ADMIN_COUNTRY_REQUIRED",
          });
        }
        Object.assign(filtro, countryFilter);
      }
    } else if (req.user?.rol === "ciudadano") {
      if (!req.user.pais && !req.user.idPais) {
        return res.status(403).json({
          success: false,
          message: "Tu cuenta no tiene un país registrado.",
          error: "USER_COUNTRY_REQUIRED",
        });
      }
      const countryFilter = buildCountryFilter(req.user.pais, req.user.idPais);
      if (countryFilter) Object.assign(filtro, countryFilter);
    } else {
      return res.status(403).json({
        success: false,
        message: "No autorizado.",
        error: "FORBIDDEN",
      });
    }

    const candidatos = await Usuario.find(filtro)
      .populate("idEleccion", "titulo estado pais paisPrincipal idPais")
      .select("-password");
    return res.json({ success: true, total: candidatos.length, data: candidatos });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al obtener candidatos", error: "SERVER_ERROR" });
  }
};

export const getCandidatosByEleccion = async (req, res) => {
  try {
    const eleccion = await Eleccion.findById(req.params.idEleccion);
    if (!eleccion) {
      return res.status(404).json({ success: false, message: "Elección no encontrada", error: "ELECTION_NOT_FOUND" });
    }

    if (req.user?.rol === "admin") {
      const scope = ensureAdminCountry(req, res);
      if (!scope.ok) return;
      if (!scope.global && !electionMatchesCountry(eleccion, scope.country, scope.idPais)) {
        return countryMismatch(res, "No puedes acceder a candidatos de otro país.");
      }
    }

    if (req.user?.rol === "ciudadano") {
      if (!req.user.pais && !req.user.idPais) {
        return res.status(403).json({ success: false, message: "Tu cuenta no tiene un país registrado.", error: "USER_COUNTRY_REQUIRED" });
      }
      if (!electionMatchesCountry(eleccion, req.user.pais, req.user.idPais)) {
        return countryMismatch(res, "Esta elección no corresponde al país de tu cuenta.");
      }
      if (!eleccion.permiteParticipar(req.user.pais)) {
        return res.status(403).json({
          success: false,
          message: "Esta elección no corresponde al país de tu cuenta.",
          error: "COUNTRY_NOT_ELIGIBLE",
        });
      }
    }

    const filtroCandidatos = {
      rol: "candidato",
      idEleccion: req.params.idEleccion,
      activo: true,
    };

    // Restringir por país de la elección para no exponer candidatos fuera de alcance.
    if (eleccion.alcance === "nacional") {
      const paisEleccion = eleccion.paisPrincipal || eleccion.pais;
      const countryFilter = buildCountryFilter(paisEleccion, eleccion.idPais);
      if (countryFilter) Object.assign(filtroCandidatos, countryFilter);
    } else if (eleccion.alcance === "internacional" && Array.isArray(eleccion.paisesElegibles) && eleccion.paisesElegibles.length > 0) {
      const ors = eleccion.paisesElegibles
        .map((p) => buildCountryFilter(p, null))
        .filter(Boolean)
        .flatMap((f) => f.$or || []);
      if (ors.length > 0) filtroCandidatos.$or = ors;
    } else {
      // Global: limitar al país del usuario autenticado no global (ciudadano/admin) para evitar fuga cruzada.
      if (req.user?.rol === "ciudadano") {
        const cf = buildCountryFilter(req.user.pais, req.user.idPais);
        if (cf) Object.assign(filtroCandidatos, cf);
      } else if (req.user?.rol === "admin" && !isGlobalAdmin(req.user)) {
        const scope = ensureAdminCountry(req, res);
        if (!scope.ok) return;
        const cf = buildCountryFilter(scope.country, scope.idPais);
        if (cf) Object.assign(filtroCandidatos, cf);
      }
    }

    const candidatos = await Usuario.find(filtroCandidatos).select(
      "nombre partido propuestas fotoPerfil totalVotos cedula pais idPais",
    );
    return res.json({ success: true, total: candidatos.length, data: candidatos });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al obtener candidatos", error: "SERVER_ERROR" });
  }
};

export const getCandidatoById = async (req, res) => {
  try {
    const candidato = await Usuario.findOne({ _id: req.params.id, rol: "candidato" })
      .populate("idEleccion", "titulo estado fechaInicio fechaFin pais paisPrincipal idPais")
      .select("-password");

    if (!candidato) {
      return res.status(404).json({ success: false, message: "Candidato no encontrado", error: "NOT_FOUND" });
    }

    if (req.user?.rol === "admin") {
      const scope = ensureAdminCountry(req, res);
      if (!scope.ok) return;
      if (!scope.global && !matchesCountry(candidato, scope.country, scope.idPais)) {
        return countryMismatch(res, "No puedes acceder a candidatos de otro país.");
      }
    }
    if (req.user?.rol === "ciudadano") {
      if (!req.user.pais && !req.user.idPais) {
        return res.status(403).json({ success: false, message: "Tu cuenta no tiene un país registrado.", error: "USER_COUNTRY_REQUIRED" });
      }
      if (!matchesCountry(candidato, req.user.pais, req.user.idPais)) {
        return countryMismatch(res, "No puedes acceder a candidatos de otro país.");
      }
    }

    return res.json({ success: true, data: candidato });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al obtener candidato", error: "SERVER_ERROR" });
  }
};

export const updateCandidato = async (req, res) => {
  try {
    const actual = await Usuario.findOne({ _id: req.params.id, rol: "candidato" });
    if (!actual) {
      return res.status(404).json({ success: false, message: "Candidato no encontrado", error: "NOT_FOUND" });
    }
    if (req.user?.rol === "admin") {
      const scope = ensureAdminCountry(req, res);
      if (!scope.ok) return;
      if (!scope.global && !matchesCountry(actual, scope.country, scope.idPais)) {
        return countryMismatch(res, "No puedes modificar candidatos de otro país.");
      }
      if (!scope.global) {
        delete req.body.pais;
        delete req.body.idPais;
      }
    }

    delete req.body.totalVotos;
    delete req.body.rol;
    delete req.body.password;

    // Si el admin cambia la elección, debe pertenecer al mismo país del candidato/admin.
    if (req.body.idEleccion) {
      const eleccion = await Eleccion.findById(req.body.idEleccion);
      if (!eleccion) {
        return res.status(400).json({ success: false, message: "La elección seleccionada no existe.", error: "ELECTION_NOT_FOUND" });
      }
      const targetPais = req.body.pais || actual.pais;
      const targetIdPais = req.body.idPais || actual.idPais;
      if (!electionMatchesCountry(eleccion, targetPais, targetIdPais)) {
        return res.status(400).json({
          success: false,
          message: "La elección seleccionada no pertenece al país del candidato.",
          error: "COUNTRY_MISMATCH",
        });
      }
    }

    const candidato = await Usuario.findOneAndUpdate(
      { _id: req.params.id, rol: "candidato" },
      { $set: req.body },
      { new: true, runValidators: true },
    )
      .populate("idEleccion", "titulo")
      .select("-password");

    return res.json({ success: true, message: "Candidato actualizado correctamente", data: candidato });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al actualizar candidato", error: "SERVER_ERROR" });
  }
};

export const deleteCandidato = async (req, res) => {
  try {
    const candidato = await Usuario.findOne({ _id: req.params.id, rol: "candidato" });
    if (!candidato) {
      return res.status(404).json({ success: false, message: "Candidato no encontrado", error: "NOT_FOUND" });
    }
    if (req.user?.rol === "admin") {
      const scope = ensureAdminCountry(req, res);
      if (!scope.ok) return;
      if (!scope.global && !matchesCountry(candidato, scope.country, scope.idPais)) {
        return countryMismatch(res, "No puedes eliminar candidatos de otro país.");
      }
    }
    if (candidato.totalVotos > 0) {
      return res.status(400).json({
        success: false,
        message: `No se puede eliminar. El candidato tiene ${candidato.totalVotos} votos registrados.`,
        error: "HAS_VOTES",
      });
    }
    await Usuario.findByIdAndDelete(req.params.id);
    return res.json({ success: true, message: "Candidato eliminado correctamente" });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al eliminar candidato", error: "SERVER_ERROR" });
  }
};

export const desactivarCandidato = async (req, res) => {
  try {
    const candidato = await Usuario.findOne({ _id: req.params.id, rol: "candidato" });
    if (!candidato) {
      return res.status(404).json({ success: false, message: "Candidato no encontrado", error: "NOT_FOUND" });
    }
    if (req.user?.rol === "admin") {
      const scope = ensureAdminCountry(req, res);
      if (!scope.ok) return;
      if (!scope.global && !matchesCountry(candidato, scope.country, scope.idPais)) {
        return countryMismatch(res, "No puedes modificar candidatos de otro país.");
      }
    }
    const updated = await Usuario.findOneAndUpdate(
      { _id: req.params.id, rol: "candidato" },
      { activo: false },
      { new: true },
    ).select("-password");
    return res.json({ success: true, message: "Candidato desactivado correctamente", data: updated });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al desactivar candidato", error: "SERVER_ERROR" });
  }
};

export default {
  getCandidatos,
  getCandidatosByEleccion,
  getCandidatoById,
  updateCandidato,
  deleteCandidato,
  desactivarCandidato,
};
