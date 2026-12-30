import Eleccion from "../models/Eleccion.js";
import Voto from "../models/Voto.js";
import TipoEleccion from "../models/TipoEleccion.js";
import { getAdminCountry, isGlobalAdmin, countryMismatch, normalizeCountry, electionMatchesCountry } from "../utils/countryScope.js";

const normalizePais = (value) => String(value || "").trim();

const resolveAdminPais = (req, bodyPais) => {
  if (isGlobalAdmin(req.user)) return normalizePais(bodyPais);
  return getAdminCountry(req.user) || "";
};

const canAdminAccessElection = (req, eleccion) => {
  if (isGlobalAdmin(req.user)) return { ok: true };
  const adminCountry = getAdminCountry(req.user);
  if (!adminCountry) return { ok: false, code: "ADMIN_COUNTRY_REQUIRED" };
  if (!electionMatchesCountry(eleccion, adminCountry, req.user.idPais)) {
    return { ok: false, code: "COUNTRY_MISMATCH" };
  }
  return { ok: true, adminCountry };
};

const countryFilter = (countryName, countryId = null) => ({
  $or: [
    ...(countryName ? [{ pais: countryName }, { paisPrincipal: countryName }] : []),
    ...(countryId ? [{ idPais: countryId }] : []),
  ],
});

// Comparación normalizada (mayúsculas y acentos) para filtros explícitos por país.
const regexPaisNormalizado = (valor) => {
  const normalizado = normalizeCountry(valor);
  const variantes = {
    a: "[aáàäãâ]",
    e: "[eéèëê]",
    i: "[iíìïî]",
    o: "[oóòöõô]",
    u: "[uúùüû]",
    n: "[nñ]",
  };
  const patron = Array.from(normalizado)
    .map((ch) => variantes[ch] || ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("");
  return new RegExp(`^${patron}$`, "i");
};

const countryFilterNormalizado = (countryName, countryId = null) => ({
  $or: [
    ...(countryName
      ? [
          { pais: regexPaisNormalizado(countryName) },
          { paisPrincipal: regexPaisNormalizado(countryName) },
        ]
      : []),
    ...(countryId ? [{ idPais: countryId }] : []),
  ],
});

export const createEleccion = async (req, res) => {
  try {
    const { titulo, descripcion, idTipoEleccion, alcance, paisPrincipal, paisesElegibles, idPais } = req.body;
    const pais = resolveAdminPais(req, req.body.pais || paisPrincipal);

    if (!titulo || !idTipoEleccion) {
      return res.status(400).json({
        success: false,
        message: "Título y tipo de elección son obligatorios.",
        error: "MISSING_FIELDS",
      });
    }
    if (!pais) {
      return res.status(400).json({
        success: false,
        message: "El país de la elección es obligatorio.",
        error: "COUNTRY_REQUIRED",
      });
    }
    if (req.user?.rol === "admin" && !isGlobalAdmin(req.user) && !getAdminCountry(req.user)) {
      return res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
    }

    const tipo = await TipoEleccion.findById(idTipoEleccion);
    if (!tipo) {
      return res.status(400).json({ success: false, message: "Tipo de elección no encontrado.", error: "INVALID_TIPO_ELECCION" });
    }
    // El tipo debe pertenecer al mismo país (o admin global puede cruzar solo si coincide explícitamente)
    if (normalizeCountry(tipo.pais) !== normalizeCountry(pais)) {
      return res.status(400).json({ success: false, message: "El tipo de elección no pertenece al país seleccionado.", error: "TIPO_ELECCION_COUNTRY_MISMATCH" });
    }

    const existeTitulo = await Eleccion.findOne({
      titulo: { $regex: new RegExp(`^${titulo.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") },
      pais,
    });
    if (existeTitulo) {
      return res.status(400).json({
        success: false,
        message: `Ya existe una elección con el título "${titulo}" en ${pais}.`,
        error: "TITULO_EXISTS",
      });
    }

    if (alcance === "internacional" && (!Array.isArray(paisesElegibles) || paisesElegibles.length === 0)) {
      return res.status(400).json({
        success: false,
        message: "Las elecciones internacionales requieren al menos un país elegible.",
        error: "COUNTRIES_REQUIRED",
      });
    }

    const payload = {
      ...req.body,
      pais,
      paisPrincipal: paisPrincipal || pais,
      idPais: idPais || null,
    };
    // For non-global admin, force country ownership
    if (!isGlobalAdmin(req.user)) {
      payload.pais = getAdminCountry(req.user);
      payload.paisPrincipal = payload.paisPrincipal || payload.pais;
      // keep alcance/paisesElegibles as provided, but owner country is admin country
      if (!payload.paisPrincipal) payload.paisPrincipal = payload.pais;
    }

    const nuevaEleccion = new Eleccion(payload);
    const saved = await nuevaEleccion.save();

    return res.status(201).json({
      success: true,
      message: "Elección creada exitosamente.",
      data: saved,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, message: "Ya existe una elección con ese título en este país.", error: "DUPLICATE_ELECCION" });
    }
    console.error("Error en createEleccion:", error);
    return res.status(500).json({
      success: false,
      message: "Error al crear elección.",
      error: "SERVER_ERROR",
    });
  }
};

export const updateEleccion = async (req, res) => {
  try {
    const actual = await Eleccion.findById(req.params.id);
    if (!actual) {
      return res.status(404).json({ success: false, message: "Elección no encontrada", error: "NOT_FOUND" });
    }

    const access = canAdminAccessElection(req, actual);
    if (!access.ok) {
      if (access.code === "ADMIN_COUNTRY_REQUIRED") {
        return res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
      }
      return countryMismatch(res, "No puedes modificar elecciones de otro país.");
    }

    const updates = { ...req.body };
    // Normal admin cannot move election to another country
    if (!isGlobalAdmin(req.user)) {
      updates.pais = actual.pais;
      if (updates.paisPrincipal && normalizeCountry(updates.paisPrincipal) !== normalizeCountry(actual.pais) && updates.alcance === "nacional") {
        // allow paisPrincipal only when same as owner for national by default; keep simple
      }
      // Force owner country
      updates.pais = getAdminCountry(req.user);
    } else if (updates.pais !== undefined) {
      updates.pais = normalizePais(updates.pais);
    }

    // Validate tipo belongs to target country when changed
    const targetPais = updates.pais || actual.pais;
    if (updates.idTipoEleccion) {
      const tipo = await TipoEleccion.findById(updates.idTipoEleccion);
      if (!tipo) return res.status(400).json({ success: false, message: "Tipo de elección no encontrado.", error: "INVALID_TIPO_ELECCION" });
      if (normalizeCountry(tipo.pais) !== normalizeCountry(targetPais)) {
        return res.status(400).json({ success: false, message: "El tipo de elección no pertenece al país de la elección.", error: "TIPO_ELECCION_COUNTRY_MISMATCH" });
      }
    }

    if (updates.alcance === "nacional" && !updates.paisPrincipal && !actual.paisPrincipal && !targetPais) {
      return res.status(400).json({ success: false, message: "Las elecciones nacionales requieren un país principal.", error: "COUNTRY_REQUIRED" });
    }
    if (
      updates.alcance === "internacional" &&
      (!Array.isArray(updates.paisesElegibles) || updates.paisesElegibles.length === 0) &&
      (!Array.isArray(actual.paisesElegibles) || actual.paisesElegibles.length === 0)
    ) {
      return res.status(400).json({ success: false, message: "Las elecciones internacionales requieren al menos un país elegible.", error: "COUNTRIES_REQUIRED" });
    }

    // Si la elección ya tiene votos, proteger campos críticos (incluye país)
    const camposCriticos = [
      "fechaInicio",
      "fechaFin",
      "idTipoEleccion",
      "alcance",
      "paisPrincipal",
      "paisesElegibles",
      "pais",
      "idPais",
    ];
    const intentaCambiarCritico = camposCriticos.some((campo) =>
      Object.prototype.hasOwnProperty.call(req.body, campo),
    );

    if (intentaCambiarCritico) {
      const totalVotos = await Voto.countDocuments({ idEleccion: req.params.id });
      if (totalVotos > 0) {
        // allow no-op pais updates
        const changingPais = Object.prototype.hasOwnProperty.call(req.body, "pais") &&
          normalizeCountry(req.body.pais) !== normalizeCountry(actual.pais);
        const changingOtherCritical = ["fechaInicio","fechaFin","idTipoEleccion","alcance","paisPrincipal","paisesElegibles","idPais"]
          .some((campo) => Object.prototype.hasOwnProperty.call(req.body, campo));
        if (changingPais || changingOtherCritical) {
          return res.status(400).json({
            success: false,
            message: "Esta elección ya tiene votos registrados. No se pueden modificar fechas, tipo ni país.",
            error: "ELECTION_HAS_VOTES",
          });
        }
      }
    }

    const eleccion = await Eleccion.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: false },
    ).populate("idTipoEleccion", "nombre");

    return res.status(200).json({
      success: true,
      message: "Elección actualizada correctamente.",
      data: eleccion,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, message: "Ya existe una elección con ese título en este país.", error: "DUPLICATE_ELECCION" });
    }
    return res.status(500).json({
      success: false,
      message: "Error al actualizar elección.",
      error: "SERVER_ERROR",
    });
  }
};

export const getElecciones = async (req, res) => {
  try {
    let filtro = {};
    if (req.user?.rol === "admin") {
      const adminCountry = getAdminCountry(req.user);
      if (!isGlobalAdmin(req.user)) {
        if (!adminCountry) return res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
        filtro = countryFilter(adminCountry, req.user.idPais);
      } else if (req.query.pais || req.query.idPais) {
        const idPaisConsulta = /^[a-f\d]{24}$/i.test(String(req.query.idPais || ""))
          ? req.query.idPais
          : null;
        filtro = countryFilterNormalizado(
          normalizePais(req.query.pais),
          idPaisConsulta,
        );
      }
    } else if (req.user?.rol === "ciudadano") {
      if (!req.user.pais) return res.status(403).json({ success: false, message: "Tu cuenta no tiene un país registrado.", error: "USER_COUNTRY_REQUIRED" });
      filtro = countryFilter(req.user.pais, req.user.idPais);
    }
    const elecciones = await Eleccion.find(filtro)
      .populate("idTipoEleccion", "nombre activa")
      .sort({ createdAt: -1 });
    return res.status(200).json({ success: true, total: elecciones.length, data: elecciones });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al obtener elecciones.", error: "SERVER_ERROR" });
  }
};

export const getEleccionesActivas = async (req, res) => {
  try {
    const hoy = new Date();
    const modoPostulacion =
      req.query.modo === "postulacion" ||
      req.query.para === "postulacion" ||
      req.query.postulacion === "true";
    const paisExplicito = normalizePais(req.query.pais);
    const idPaisExplicito = /^[a-f\d]{24}$/i.test(String(req.query.idPais || ""))
      ? req.query.idPais
      : null;

    // En modo postulación listamos elecciones activas disponibles para recibir candidatos.
    // Se incluyen elecciones "proxima" o "abierta_postulacion" que no estén finalizadas/canceladas
    // ni vencidas. No se exige ventana de votación para permitir postulación anticipada.
    let filtro = modoPostulacion
      ? {
          activa: true,
          estado: { $in: ["proxima", "abierta_postulacion"] },
          fechaFin: { $gte: hoy },
        }
      : { activa: true, fechaInicio: { $lte: hoy }, fechaFin: { $gte: hoy } };

    // Prioridad: país explícito (flujo público de registro) > país de la sesión.
    // Si viene país explícito, NO se sobrescribe con el país del usuario autenticado
    // (evita mezclar contexto cuando hay cookie de otra sesión en el navegador).
    if (paisExplicito) {
      filtro = { ...filtro, ...countryFilterNormalizado(paisExplicito, idPaisExplicito) };
    } else if (req.user?.rol === "ciudadano") {
      if (!req.user.pais) return res.status(403).json({ success: false, message: "Tu cuenta no tiene un país registrado.", error: "USER_COUNTRY_REQUIRED" });
      filtro = { ...filtro, ...countryFilter(req.user.pais, req.user.idPais) };
    } else if (req.user?.rol === "admin" && !isGlobalAdmin(req.user)) {
      const adminCountry = getAdminCountry(req.user);
      if (!adminCountry) return res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
      filtro = { ...filtro, ...countryFilter(adminCountry, req.user.idPais) };
    } else if (modoPostulacion && !isGlobalAdmin(req.user)) {
      // Sin país no devolvemos elecciones para evitar exponer/mezclar países en registro público.
      return res.status(200).json({ success: true, total: 0, data: [] });
    }
    // Admin global en modo postulación sin país explícito: lista todas las disponibles.

    const elecciones = await Eleccion.find(filtro).populate("idTipoEleccion", "nombre").sort({ fechaInicio: 1, createdAt: -1 });

    let data = elecciones;
    if (modoPostulacion) {
      const paisObjetivo = paisExplicito || req.user?.pais || null;
      const idPaisObjetivo = idPaisExplicito || req.user?.idPais || null;
      data = elecciones.filter((e) => {
        const estado = String(e.estado || "").toLowerCase();
        const noFinalizada = estado !== "finalizada" && estado !== "cancelada";
        const noVencida = e.fechaFin ? new Date(e.fechaFin) >= hoy : true;
        const aceptaPostulacion =
          e.activa === true &&
          noFinalizada &&
          noVencida &&
          (e.abiertaPostulacion === true || estado === "abierta_postulacion" || estado === "proxima");
        const porPais = paisObjetivo
          ? electionMatchesCountry(e, paisObjetivo, idPaisObjetivo)
          : true;
        return aceptaPostulacion && porPais;
      });
    } else if (req.user?.rol === "ciudadano" && !paisExplicito) {
      data = elecciones.filter((e) => e.permiteParticipar(req.user.pais));
    }

    return res.status(200).json({ success: true, total: data.length, data });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al obtener elecciones activas.", error: "SERVER_ERROR" });
  }
};

export const getEleccionById = async (req, res) => {
  try {
    const eleccion = await Eleccion.findById(req.params.id).populate("idTipoEleccion", "nombre");
    if (!eleccion) {
      return res.status(404).json({ success: false, message: "Elección no encontrada", error: "NOT_FOUND" });
    }

    if (req.user?.rol === "admin") {
      const access = canAdminAccessElection(req, eleccion);
      if (!access.ok) {
        if (access.code === "ADMIN_COUNTRY_REQUIRED") {
          return res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
        }
        return countryMismatch(res, "No puedes acceder a elecciones de otro país.");
      }
    }

    if (req.user?.rol === "ciudadano" && !eleccion.permiteParticipar(req.user.pais)) {
      return res.status(403).json({
        success: false,
        message: "Esta elección no corresponde al país de tu cuenta.",
        error: "COUNTRY_NOT_ELIGIBLE",
      });
    }
    return res.status(200).json({ success: true, data: eleccion });
  } catch (error) {
    console.error("Error en getEleccionById:", error);
    return res.status(500).json({ success: false, message: "Error al obtener elección.", error: "SERVER_ERROR" });
  }
};

export const deleteEleccion = async (req, res) => {
  try {
    const eleccion = await Eleccion.findById(req.params.id);
    if (!eleccion) {
      return res.status(404).json({ success: false, message: "Elección no encontrada", error: "NOT_FOUND" });
    }
    const access = canAdminAccessElection(req, eleccion);
    if (!access.ok) {
      if (access.code === "ADMIN_COUNTRY_REQUIRED") {
        return res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
      }
      return countryMismatch(res, "No puedes eliminar elecciones de otro país.");
    }

    const votosCount = await Voto.countDocuments({ idEleccion: req.params.id });
    if (votosCount > 0) {
      return res.status(400).json({
        success: false,
        message: `No se puede eliminar. La elección tiene ${votosCount} voto(s) registrado(s).`,
        error: "HAS_VOTES",
      });
    }

    await Eleccion.findByIdAndDelete(req.params.id);
    return res.status(200).json({ success: true, message: "Elección eliminada correctamente." });
  } catch (error) {
    console.error("ERROR en deleteEleccion:", error.message);
    return res.status(500).json({ success: false, message: "Error al eliminar elección.", error: "SERVER_ERROR" });
  }
};

export const desactivarEleccion = async (req, res) => {
  try {
    const eleccion = await Eleccion.findById(req.params.id);
    if (!eleccion) {
      return res.status(404).json({ success: false, message: "Elección no encontrada", error: "NOT_FOUND" });
    }
    const access = canAdminAccessElection(req, eleccion);
    if (!access.ok) {
      if (access.code === "ADMIN_COUNTRY_REQUIRED") {
        return res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
      }
      return countryMismatch(res, "No puedes modificar elecciones de otro país.");
    }
    const updated = await Eleccion.findByIdAndUpdate(req.params.id, { activa: false }, { new: true });
    return res.status(200).json({ success: true, message: "Elección desactivada correctamente.", data: updated });
  } catch (error) {
    console.error("ERROR en desactivarEleccion:", error.message);
    return res.status(500).json({ success: false, message: "Error al desactivar elección.", error: "SERVER_ERROR" });
  }
};

export const getEleccionesCiudadano = async (req, res) => {
  try {
    const idCiudadano = req.user._id;
    const hoy = new Date();
    const userPais = req.user.pais;
    if (!userPais) {
      return res.status(403).json({ success: false, message: "Tu cuenta no tiene un país registrado.", error: "USER_COUNTRY_REQUIRED" });
    }

    const activas = await Eleccion.find({
      activa: true,
      fechaInicio: { $lte: hoy },
      fechaFin: { $gte: hoy },
      $or: [
        { pais: userPais },
        { paisPrincipal: userPais },
        ...(req.user.idPais ? [{ idPais: req.user.idPais }] : []),
      ],
    }).populate("idTipoEleccion", "nombre");
    const activasElegibles = activas.filter((eleccion) => eleccion.permiteParticipar(userPais));

    const votos = await Voto.find({ idCiudadano }).select("idEleccion");
    const idsVotadas = votos.map((v) => v.idEleccion.toString());

    const votadas = await Eleccion.find({
      _id: { $in: idsVotadas },
      $or: [
        { pais: userPais },
        { paisPrincipal: userPais },
        ...(req.user.idPais ? [{ idPais: req.user.idPais }] : []),
      ],
    }).populate("idTipoEleccion", "nombre");
    const votadasElegibles = votadas.filter((eleccion) => eleccion.permiteParticipar(userPais));

    const mapaElecciones = new Map();
    [...activasElegibles, ...votadasElegibles].forEach((e) => mapaElecciones.set(e._id.toString(), e));
    const data = Array.from(mapaElecciones.values());

    return res.status(200).json({ success: true, total: data.length, data });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al obtener elecciones del ciudadano.", error: "SERVER_ERROR" });
  }
};

export default {
  createEleccion,
  updateEleccion,
  getElecciones,
  getEleccionesCiudadano,
  getEleccionesActivas,
  getEleccionById,
  deleteEleccion,
  desactivarEleccion,
};

