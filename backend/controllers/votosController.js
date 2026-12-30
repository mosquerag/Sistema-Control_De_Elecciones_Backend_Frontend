import mongoose from "mongoose";
import Voto from "../models/Voto.js";
import VotoAnonimo from "../models/VotoAnonimo.js";
import Usuario from "../models/Usuario.js";
import Eleccion from "../models/Eleccion.js";
import { getAdminCountry, isGlobalAdmin, countryMismatch, normalizeCountry } from "../utils/countryScope.js";

const ensureAdminCountry = (req, res) => {
  if (isGlobalAdmin(req.user)) return { ok: true, country: null };
  const country = getAdminCountry(req.user);
  if (!country) {
    res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
    return { ok: false };
  }
  return { ok: true, country };
};

export const createVoto = async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const { idEleccion, idCandidato } = req.body;
    const idCiudadano = req.user._id;

    if (!idEleccion || !idCandidato) {
      return res.status(400).json({ success: false, message: "idEleccion e idCandidato son obligatorios", error: "MISSING_FIELDS" });
    }

    const eleccion = await Eleccion.findById(idEleccion);
    if (!eleccion) {
      return res.status(404).json({ success: false, message: "Elección no encontrada", error: "ELECTION_NOT_FOUND" });
    }

    if (!req.user.pais) {
      return res.status(403).json({ success: false, message: "Tu cuenta no tiene un país registrado.", error: "USER_COUNTRY_REQUIRED" });
    }
    if (normalizeCountry(eleccion.pais) !== normalizeCountry(req.user.pais)) {
      return countryMismatch(res, "No puedes votar en una elección de otro país.");
    }

    const ahora = new Date();
    if (ahora < eleccion.fechaInicio || ahora > eleccion.fechaFin || !eleccion.activa) {
      return res.status(400).json({ success: false, message: "La elección no está activa en este momento", error: "ELECTION_NOT_ACTIVE" });
    }

    if (!eleccion.permiteParticipar(req.user.pais)) {
      return res.status(403).json({ success: false, message: "Tu país no puede participar en esta elección.", error: "COUNTRY_NOT_ELIGIBLE" });
    }

    const candidato = await Usuario.findOne({ _id: idCandidato, rol: "candidato", idEleccion, activo: true });
    if (!candidato) {
      return res.status(400).json({ success: false, message: "Candidato no válido para esta elección", error: "INVALID_CANDIDATE" });
    }

    if (eleccion.alcance === "nacional" &&
        String(candidato.pais || "").trim().toLowerCase() !== String(eleccion.paisPrincipal || "").trim().toLowerCase()) {
      return res.status(400).json({ success: false, message: "El candidato no pertenece al país de esta elección.", error: "INVALID_CANDIDATE_COUNTRY" });
    }
    if (eleccion.alcance === "internacional" && Array.isArray(eleccion.paisesElegibles) && eleccion.paisesElegibles.length > 0 &&
        !eleccion.paisesElegibles.some((pais) => String(pais).trim().toLowerCase() === String(candidato.pais || "").trim().toLowerCase())) {
      return res.status(400).json({ success: false, message: "El candidato no pertenece a uno de los países elegibles.", error: "INVALID_CANDIDATE_COUNTRY" });
    }

    let nuevoVoto;
    await session.withTransaction(async () => {
      const votos = await Voto.create([{ idCiudadano, idEleccion, ipAddress: req.ip }], { session });
      nuevoVoto = votos[0];
      await VotoAnonimo.create([{ idEleccion, idCandidato }], { session });
      await Usuario.findByIdAndUpdate(idCandidato, { $inc: { totalVotos: 1 } }, { session });
      await Eleccion.findByIdAndUpdate(idEleccion, { $inc: { totalVotantes: 1 } }, { session });
    });

    return res.status(201).json({ success: true, message: "Tu voto ha sido registrado exitosamente.", data: { id: nuevoVoto._id, fechaVoto: nuevoVoto.fechaVoto } });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ success: false, message: "Ya has votado en esta elección.", error: "DUPLICATE_VOTE" });
    }
    return res.status(500).json({ success: false, message: "Error al registrar voto", error: "SERVER_ERROR" });
  } finally {
    session.endSession();
  }
};

export const checkVoto = async (req, res) => {
  try {
    const eleccion = await Eleccion.findById(req.params.idEleccion).select("pais");
    if (!eleccion) return res.status(404).json({ success: false, message: "Elección no encontrada", error: "ELECTION_NOT_FOUND" });
    if (req.user?.rol === "ciudadano" && normalizeCountry(eleccion.pais) !== normalizeCountry(req.user.pais)) {
      return countryMismatch(res, "No puedes consultar elecciones de otro país.");
    }
    const voto = await Voto.findOne({ idCiudadano: req.user._id, idEleccion: req.params.idEleccion });
    return res.json({ success: true, data: { yaVoto: !!voto, voto: voto || null } });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al verificar voto", error: "SERVER_ERROR" });
  }
};

export const getMisVotos = async (req, res) => {
  try {
    const votos = await Voto.find({ idCiudadano: req.user._id })
      .populate("idEleccion", "titulo descripcion estado pais")
      .sort({ fechaVoto: -1 });
    const data = req.user?.pais
      ? votos.filter((v) => v.idEleccion && normalizeCountry(v.idEleccion.pais) === normalizeCountry(req.user.pais))
      : votos;
    return res.json({ success: true, total: data.length, data });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al obtener historial de votos", error: "SERVER_ERROR" });
  }
};

export const getVotos = async (req, res) => {
  try {
    const scope = ensureAdminCountry(req, res);
    if (!scope.ok) return;
    const filtro = {};
    if (scope.country) {
      const elecciones = await Eleccion.find({ pais: scope.country }).select("_id");
      filtro.idEleccion = { $in: elecciones.map((e) => e._id) };
    }
    const votos = await Voto.find(filtro)
      .populate("idCiudadano", "nombre cedula pais")
      .populate("idEleccion", "titulo pais")
      .sort({ fechaVoto: -1 });
    return res.json({ success: true, total: votos.length, data: votos });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al obtener votos", error: "SERVER_ERROR" });
  }
};

export const getVotosByEleccion = async (req, res) => {
  try {
    const eleccion = await Eleccion.findById(req.params.idEleccion).select("pais");
    if (!eleccion) return res.status(404).json({ success: false, message: "Elección no encontrada", error: "ELECTION_NOT_FOUND" });
    const scope = ensureAdminCountry(req, res);
    if (!scope.ok) return;
    if (scope.country && normalizeCountry(eleccion.pais) !== normalizeCountry(scope.country)) {
      return countryMismatch(res, "No puedes acceder a votos de otro país.");
    }
    const votos = await Voto.find({ idEleccion: req.params.idEleccion })
      .populate("idCiudadano", "nombre cedula pais")
      .sort({ fechaVoto: -1 });
    return res.json({ success: true, total: votos.length, data: votos });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al obtener votos de la elección", error: "SERVER_ERROR" });
  }
};

export const getVotoById = async (req, res) => {
  try {
    const voto = await Voto.findById(req.params.id)
      .populate("idCiudadano", "nombre cedula pais")
      .populate("idEleccion", "titulo pais");

    if (!voto) {
      return res.status(404).json({ success: false, message: "Voto no encontrado", error: "NOT_FOUND" });
    }
    const scope = ensureAdminCountry(req, res);
    if (!scope.ok) return;
    if (scope.country && normalizeCountry(voto.idEleccion?.pais) !== normalizeCountry(scope.country)) {
      return countryMismatch(res, "No puedes acceder a votos de otro país.");
    }
    return res.json({ success: true, data: voto });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al obtener voto", error: "SERVER_ERROR" });
  }
};

export default {
  createVoto,
  checkVoto,
  getMisVotos,
  getVotos,
  getVotosByEleccion,
  getVotoById,
};
