import express from 'express';
import Usuario from '../models/Usuario.js';
import Voto from '../models/Voto.js';
import Eleccion from '../models/Eleccion.js';
import Pais from '../models/Pais.js';
import { normalizeCountry } from '../utils/countryScope.js';
import { verifyTokenOptional } from '../middlewares/verifyToken.js';

const router = express.Router();

const DEFAULT_PUBLIC_COUNTRY = 'Colombia';
const DEFAULT_PUBLIC_COUNTRIES = ['Colombia', 'Estados Unidos', 'Francia'];
const ACTIVE_CANDIDATE_FILTER = {
  rol: 'candidato',
  estado: 'activo',
  activo: true,
  eliminado: { $ne: true },
};

const escapeRegex = (value) =>
  String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Clave comparable de país usando countryScope.js y sin acentos
const countryKey = (value) =>
  normalizeCountry(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');

// Regex exacta (^...$) insensible a mayúsculas y acentos: jamás mezcla países distintos
const buildCountryRegex = (value) => {
  const normalized = normalizeCountry(value).replace(/\s+/g, ' ');
  if (!normalized) return null;
  const variantes = {
    a: '[aáàäâã]',
    e: '[eéèëê]',
    i: '[iíìïî]',
    o: '[oóòöô]',
    u: '[uúùüû]',
    n: '[nñ]',
  };
  const patron = Array.from(normalized)
    .map((ch) => (ch === ' ' ? '\\s+' : variantes[ch] || escapeRegex(ch)))
    .join('');
  return new RegExp(`^${patron}$`, 'i');
};

const getPublicCandidatos = async (req, res) => {
  try {
    // Prioridad: ?pais (string único) > país del usuario autenticado (si hay sesión) > Colombia
    const queryPais =
      typeof req.query.pais === 'string' ? req.query.pais.trim() : '';
    let paisSolicitado = queryPais || String(req.user?.pais || '').trim();

    if (!paisSolicitado && req.user?.idPais) {
      const paisDoc = await Pais.findById(req.user.idPais)
        .select('nombre')
        .lean();
      paisSolicitado = paisDoc?.nombre || '';
    }
    if (!paisSolicitado) paisSolicitado = DEFAULT_PUBLIC_COUNTRY;

    const countryRegex =
      buildCountryRegex(paisSolicitado) || buildCountryRegex(DEFAULT_PUBLIC_COUNTRY);

    // Whitelist estricta de campos públicos (nunca cedula, email, telefono, password, etc.)
    const candidatos = await Usuario.find({
      ...ACTIVE_CANDIDATE_FILTER,
      pais: countryRegex,
    })
      .select('_id nombre partido propuestas fotoPerfil pais idEleccion')
      .populate('idEleccion', 'titulo pais')
      .sort({ nombre: 1 })
      .lean();

    // Países disponibles: catálogo base + países con candidatos activos + colección Pais
    const [paisesConCandidatos, paisesCatalogo] = await Promise.all([
      Usuario.distinct('pais', {
        ...ACTIVE_CANDIDATE_FILTER,
        pais: { $type: 'string', $nin: [''] },
      }),
      Pais.find({ activa: true }).select('nombre').lean(),
    ]);

    const mapaPaises = new Map();
    const agregarPais = (nombre) => {
      if (typeof nombre !== 'string') return;
      const limpio = nombre.trim().replace(/\s+/g, ' ');
      const clave = countryKey(limpio);
      if (!clave || mapaPaises.has(clave)) return;
      mapaPaises.set(clave, limpio);
    };

    [
      ...DEFAULT_PUBLIC_COUNTRIES,
      ...paisesConCandidatos,
      ...paisesCatalogo.map((p) => p.nombre),
    ].forEach(agregarPais);

    const paisesDisponibles = Array.from(mapaPaises.values()).sort((a, b) =>
      a.localeCompare(b, 'es', { sensitivity: 'base' })
    );

    // Nombre canónico para el país aplicado (ej. ?pais=colombia -> "Colombia")
    const claveAplicada = countryKey(paisSolicitado);
    const paisAplicado =
      paisesDisponibles.find((p) => countryKey(p) === claveAplicada) ||
      paisSolicitado;

    return res.json({
      success: true,
      paisAplicado,
      paisesDisponibles,
      total: candidatos.length,
      data: candidatos,
    });
  } catch (error) {
    console.error('❌ [PUBLIC] Error al obtener candidatos:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Error al obtener candidatos',
      error: 'SERVER_ERROR',
    });
  }
};

// ═══════════════════════════════════════════════════════════════════════
// RUTA: GET /api/public/stats
// ═══════════════════════════════════════════════════════════════════════

router.get('/stats', async (req, res) => {
  try {
    const [totalVotos, totalCiudadanos, totalCandidatos, eleccionesActivas] = await Promise.all([
      Voto.countDocuments(),
      Usuario.countDocuments({ rol: 'ciudadano', estado: 'activo' }),
      Usuario.countDocuments({ rol: 'candidato', estado: 'activo' }),
      Eleccion.countDocuments({ activa: true })
    ]);

    const ciudadanosQueVotaron = await Voto.distinct('idCiudadano');
    const totalCiudadanosQueVotaron = ciudadanosQueVotaron.length;

    const participacion = totalCiudadanos > 0 
      ? Math.round((totalCiudadanosQueVotaron / totalCiudadanos) * 100) 
      : 0;

    const data = {
      totalVotos,
      totalCiudadanos,
      totalCandidatos,
      eleccionesActivas,
      participacion,
      totalCiudadanosQueVotaron
    };

    res.json({
      success: true,
      data
    });

  } catch (error) {
    console.error('❌ [PUBLIC] Error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Error al obtener estadísticas',
      error: 'SERVER_ERROR'
    });
  }
});

// ═══════════════════════════════════════════════════════════════════════
// RUTA: GET /api/public/candidatos
// Público (publicLimiter se aplica al montar /api/public en index.js)
// ═══════════════════════════════════════════════════════════════════════

router.get('/candidatos', verifyTokenOptional, getPublicCandidatos);

export default router;