import express from "express";
import Usuario from "../models/Usuario.js";
import Voto from "../models/Voto.js";
import Eleccion from "../models/Eleccion.js";
import Pais from "../models/Pais.js";
import { verifyTokenOptional } from "../middlewares/verifyToken.js";
import {
  detectCountryFromRequest,
  getCountryAliases,
  normalizeCountryKey,
  resolveCountryFromCode,
  resolveCountryFromName,
} from "../utils/countryResolver.js";

const router = express.Router();

const ACTIVE_CANDIDATE_FILTER = {
  rol: "candidato",
  estado: "activo",
  activo: true,
  eliminado: { $ne: true },
};

const escapeRegex = (value) =>
  String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Regex exacta (^...$) insensible a mayúsculas y acentos para cualquier país del mundo
const buildCountryRegex = (value) => {
  const normalized = normalizeCountryKey(value);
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
    .map((ch) => (ch === " " ? "\\s+" : variantes[ch] || escapeRegex(ch)))
    .join("");
  return new RegExp(`^${patron}$`, "i");
};

const resolveCountryDisplay = (raw) => {
  const match = resolveCountryFromCode(raw) || resolveCountryFromName(raw);
  if (match) return { isoCode: match.isoCode, country: match.nameEs };
  return { isoCode: null, country: String(raw || "").trim() || "Colombia" };
};

// ═══════════════════════════════════════════════════════════════════════
// RUTA: GET /api/public/location?tz=America/Bogota
// Detecta automáticamente el país desde cabeceras geo / IP / zona horaria
// ═══════════════════════════════════════════════════════════════════════
router.get("/location", async (req, res) => {
  try {
    const tz = typeof req.query.tz === "string" ? req.query.tz.trim() : "";
    const detected = await detectCountryFromRequest(req, tz);
    return res.json({
      success: true,
      ...detected,
    });
  } catch (error) {
    console.error("❌ [PUBLIC] Error al detectar ubicación:", error.message);
    return res.json({
      success: true,
      isoCode: "CO",
      country: "Colombia",
      countryEn: "Colombia",
      source: "default",
    });
  }
});

// ═══════════════════════════════════════════════════════════════════════
// RUTA: GET /api/public/candidatos?pais=...&tz=...
// Funciona con TODOS los países del mundo (nombres en español, inglés o ISO)
// ═══════════════════════════════════════════════════════════════════════
const getPublicCandidatos = async (req, res) => {
  try {
    const queryPais =
      typeof req.query.pais === "string" ? req.query.pais.trim() : "";
    const queryTz =
      typeof req.query.tz === "string" ? req.query.tz.trim() : "";

    let paisSolicitado = queryPais || String(req.user?.pais || "").trim();
    let source = queryPais ? "query" : req.user?.pais ? "user" : "auto";
    let isoCode = null;

    if (!paisSolicitado && req.user?.idPais) {
      const paisDoc = await Pais.findById(req.user.idPais)
        .select("nombre")
        .lean();
      if (paisDoc?.nombre) {
        paisSolicitado = paisDoc.nombre;
        source = "user";
      }
    }

    if (!paisSolicitado) {
      const detected = await detectCountryFromRequest(req, queryTz);
      paisSolicitado = detected.country;
      isoCode = detected.isoCode;
      source = detected.source;
    } else {
      const display = resolveCountryDisplay(paisSolicitado);
      paisSolicitado = display.country;
      isoCode = display.isoCode;
    }

    // Buscar coincidencias exactas usando alias en español, inglés y código ISO
    const aliases = getCountryAliases(paisSolicitado);
    const regexList = aliases.map(buildCountryRegex).filter(Boolean);

    const candidatos = await Usuario.find({
      ...ACTIVE_CANDIDATE_FILTER,
      ...(regexList.length > 0 ? { pais: { $in: regexList } } : {}),
    })
      .select("_id nombre partido propuestas fotoPerfil pais idEleccion")
      .populate("idEleccion", "titulo pais")
      .sort({ nombre: 1 })
      .lean();

    return res.json({
      success: true,
      paisAplicado: paisSolicitado,
      isoCode,
      source,
      total: candidatos.length,
      data: candidatos,
    });
  } catch (error) {
    console.error("❌ [PUBLIC] Error al obtener candidatos:", error.message);
    return res.status(500).json({
      success: false,
      message: "Error al obtener candidatos",
      error: "SERVER_ERROR",
    });
  }
};

// ═══════════════════════════════════════════════════════════════════════
// RUTA: GET /api/public/stats
// ═══════════════════════════════════════════════════════════════════════
router.get("/stats", async (req, res) => {
  try {
    const [totalVotos, totalCiudadanos, totalCandidatos, eleccionesActivas] =
      await Promise.all([
        Voto.countDocuments(),
        Usuario.countDocuments({ rol: "ciudadano", estado: "activo" }),
        Usuario.countDocuments({ rol: "candidato", estado: "activo" }),
        Eleccion.countDocuments({ activa: true }),
      ]);

    const ciudadanosQueVotaron = await Voto.distinct("idCiudadano");
    const totalCiudadanosQueVotaron = ciudadanosQueVotaron.length;

    const participacion =
      totalCiudadanos > 0
        ? Math.round((totalCiudadanosQueVotaron / totalCiudadanos) * 100)
        : 0;

    res.json({
      success: true,
      data: {
        totalVotos,
        totalCiudadanos,
        totalCandidatos,
        eleccionesActivas,
        participacion,
        totalCiudadanosQueVotaron,
      },
    });
  } catch (error) {
    console.error("❌ [PUBLIC] Error:", error.message);
    res.status(500).json({
      success: false,
      message: "Error al obtener estadísticas",
      error: "SERVER_ERROR",
    });
  }
});

router.get("/candidatos", verifyTokenOptional, getPublicCandidatos);

export default router;