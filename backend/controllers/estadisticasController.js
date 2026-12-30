import Voto from "../models/Voto.js";
import VotoAnonimo from "../models/VotoAnonimo.js";
import Usuario from "../models/Usuario.js";
import Eleccion from "../models/Eleccion.js";
import mongoose from "mongoose";
import { getAdminCountry, isGlobalAdmin, countryMismatch, normalizeCountry, electionMatchesCountry } from "../utils/countryScope.js";

const ensureAdminCountry = (req, res) => {
  if (isGlobalAdmin(req.user)) return { ok: true, country: null };
  const country = getAdminCountry(req.user);
  if (!country) {
    res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
    return { ok: false };
  }
  return { ok: true, country };
};

const canAccessElection = (req, eleccion) => {
  if (!eleccion) return { ok: false, status: 404, message: "Elección no encontrada", error: "NOT_FOUND" };
  if (req.user?.rol === "admin") {
    if (isGlobalAdmin(req.user)) return { ok: true };
    const adminCountry = getAdminCountry(req.user);
    if (!adminCountry) return { ok: false, status: 403, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" };
    if (!electionMatchesCountry(eleccion, adminCountry, req.user.idPais)) return { ok: false, status: 403, message: "No puedes acceder a resultados de otro país.", error: "COUNTRY_MISMATCH" };
    return { ok: true };
  }
  if (req.user?.rol === "ciudadano") {
    if (!req.user.pais) {
      return { ok: false, status: 403, message: "Tu cuenta no tiene un país registrado.", error: "USER_COUNTRY_REQUIRED" };
    }
    if (!electionMatchesCountry(eleccion, req.user.pais, req.user.idPais)) {
      return { ok: false, status: 403, message: "No puedes acceder a resultados de otro país.", error: "COUNTRY_MISMATCH" };
    }
    return { ok: true };
  }
  if (req.user?.rol === "candidato") {
    if (req.user.pais && normalizeCountry(eleccion.pais) !== normalizeCountry(req.user.pais)) {
      return { ok: false, status: 403, message: "No puedes acceder a resultados de otro país.", error: "COUNTRY_MISMATCH" };
    }
    return { ok: true };
  }
  return { ok: true };
};

export const getResultadosEleccion = async (req, res) => {
  try {
    const { idEleccion } = req.params;
    const eleccion = await Eleccion.findById(idEleccion);
    const access = canAccessElection(req, eleccion);
    if (!access.ok) return res.status(access.status).json({ success: false, message: access.message, error: access.error });

    const resultados = await VotoAnonimo.aggregate([
      { $match: { idEleccion: eleccion._id } },
      { $group: { _id: "$idCandidato", totalVotos: { $sum: 1 } } },
      { $sort: { totalVotos: -1 } },
    ]);

    const totalVotantes = eleccion.totalVotantes || 0;
    const resultadosConCandidatos = await Promise.all(
      resultados.map(async (r) => {
        const candidato = await Usuario.findById(r._id, "nombre partido fotoPerfil");
        const porcentaje = totalVotantes > 0 ? parseFloat(((r.totalVotos / totalVotantes) * 100).toFixed(2)) : 0;
        return { candidato, votos: r.totalVotos, porcentaje };
      }),
    );

    return res.status(200).json({
      success: true,
      data: {
        eleccion: { titulo: eleccion.titulo, totalVotantes, pais: eleccion.pais },
        resultados: resultadosConCandidatos,
      },
    });
  } catch (error) {
    console.error("Error en getResultadosEleccion:", error);
    return res.status(500).json({ success: false, message: "Error al obtener resultados de la elección.", error: "SERVER_ERROR" });
  }
};

export const getResultadosCandidato = async (req, res) => {
  try {
    const idCandidato = req.user._id;
    const candidato = await Usuario.findById(idCandidato).populate("idEleccion");
    if (!candidato || candidato.rol !== "candidato") {
      return res.status(403).json({ success: false, message: "No autorizado", error: "FORBIDDEN" });
    }

    const totalVotos = await VotoAnonimo.countDocuments({ idCandidato });
    const eleccion = await Eleccion.findById(candidato.idEleccion);
    if (!eleccion) {
      return res.status(404).json({ success: false, message: "Elección no encontrada", error: "NOT_FOUND" });
    }
    // candidato solo ve su país (por seguridad extra)
    if (candidato.pais && !electionMatchesCountry(eleccion, candidato.pais, candidato.idPais)) {
      return res.status(403).json({ success: false, message: "No puedes acceder a resultados de otro país.", error: "COUNTRY_MISMATCH" });
    }

    const porcentaje = eleccion.totalVotantes > 0 ? parseFloat(((totalVotos / eleccion.totalVotantes) * 100).toFixed(2)) : 0;
    const todosLosCandidatos = await Usuario.find({ rol: "candidato", idEleccion: candidato.idEleccion }).sort({ totalVotos: -1 });
    const posicion = todosLosCandidatos.findIndex((c) => c._id.equals(idCandidato)) + 1;

    const resultadosAgregados = await VotoAnonimo.aggregate([
      { $match: { idEleccion: eleccion._id } },
      { $group: { _id: "$idCandidato", totalVotos: { $sum: 1 } } },
      { $sort: { totalVotos: -1 } },
    ]);

    const resultados = await Promise.all(
      resultadosAgregados.map(async (r) => {
        const cand = await Usuario.findById(r._id, "nombre partido fotoPerfil");
        const pct = eleccion.totalVotantes > 0 ? parseFloat(((r.totalVotos / eleccion.totalVotantes) * 100).toFixed(2)) : 0;
        return { candidato: cand, votos: r.totalVotos, porcentaje: pct };
      }),
    );

    return res.status(200).json({
      success: true,
      data: {
        candidato: { _id: candidato._id, nombre: candidato.nombre, partido: candidato.partido, fotoPerfil: candidato.fotoPerfil, pais: candidato.pais },
        eleccion: { _id: eleccion._id, titulo: eleccion.titulo, totalVotantes: eleccion.totalVotantes, pais: eleccion.pais },
        misResultados: { votos: totalVotos, porcentaje, posicion },
        resultados,
      },
    });
  } catch (error) {
    console.error("Error en getResultadosCandidato:", error);
    return res.status(500).json({ success: false, message: "Error al obtener resultados del candidato.", error: "SERVER_ERROR" });
  }
};

export const getEvolucionVotos = async (req, res) => {
  try {
    const { idCandidato } = req.params;
    if (req.user.rol === "candidato" && req.user._id.toString() !== idCandidato) {
      return res.status(403).json({ success: false, message: "No autorizado", error: "FORBIDDEN" });
    }

    const candidato = await Usuario.findById(idCandidato).select("pais rol idEleccion");
    if (!candidato) return res.status(404).json({ success: false, message: "Candidato no encontrado", error: "NOT_FOUND" });

    if (req.user?.rol === "admin") {
      const scope = ensureAdminCountry(req, res);
      if (!scope.ok) return;
      if (scope.country && normalizeCountry(candidato.pais) !== normalizeCountry(scope.country)) {
        return countryMismatch(res, "No puedes acceder a resultados de otro país.");
      }
    }
    if (req.user?.rol === "ciudadano") {
      if (!req.user.pais || normalizeCountry(candidato.pais) !== normalizeCountry(req.user.pais)) {
        return countryMismatch(res, "No puedes acceder a resultados de otro país.");
      }
    }

    const evolucion = await VotoAnonimo.aggregate([
      { $match: { idCandidato: new mongoose.Types.ObjectId(idCandidato) } },
      { $group: { _id: { year: { $year: "$fechaVoto" }, month: { $month: "$fechaVoto" }, day: { $dayOfMonth: "$fechaVoto" }, hour: { $hour: "$fechaVoto" } }, votosPorHora: { $sum: 1 } } },
      { $sort: { "_id.year": 1, "_id.month": 1, "_id.day": 1, "_id.hour": 1 } },
    ]);

    return res.status(200).json({ success: true, data: evolucion });
  } catch (error) {
    console.error("Error en getEvolucionVotos:", error);
    return res.status(500).json({ success: false, message: "Error al obtener evolución de votos.", error: "SERVER_ERROR" });
  }
};

export const getParticipacionEleccion = async (req, res) => {
  try {
    const { idEleccion } = req.params;
    const eleccion = await Eleccion.findById(idEleccion);
    const access = canAccessElection(req, eleccion);
    if (!access.ok) return res.status(access.status).json({ success: false, message: access.message, error: access.error });

    const totalVotos = await Voto.countDocuments({ idEleccion });
    const porcentajeParticipacion = eleccion.totalVotantes > 0 ? parseFloat(((totalVotos / eleccion.totalVotantes) * 100).toFixed(2)) : 0;
    return res.status(200).json({
      success: true,
      data: {
        eleccion: { titulo: eleccion.titulo, totalVotantes: eleccion.totalVotantes, pais: eleccion.pais },
        participacion: { totalVotos, porcentaje: porcentajeParticipacion },
      },
    });
  } catch (error) {
    console.error("Error en getParticipacionEleccion:", error);
    return res.status(500).json({ success: false, message: "Error al obtener participación de la elección.", error: "SERVER_ERROR" });
  }
};

export default {
  getResultadosEleccion,
  getResultadosCandidato,
  getEvolucionVotos,
  getParticipacionEleccion,
};
