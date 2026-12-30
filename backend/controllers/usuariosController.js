import Usuario from "../models/Usuario.js";
import { getAdminCountry, isGlobalAdmin, countryMismatch, normalizeCountry } from "../utils/countryScope.js";

const ensureSameCountry = (req, res, targetUser) => {
  if (isGlobalAdmin(req.user)) return true;
  const adminCountry = getAdminCountry(req.user);
  if (!adminCountry) {
    res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
    return false;
  }
  if (normalizeCountry(targetUser?.pais) !== normalizeCountry(adminCountry)) {
    countryMismatch(res, "No puedes gestionar usuarios de otro país.");
    return false;
  }
  return true;
};

export const getUsuarios = async (req, res) => {
  try {
    const filtro = {};
    if (req.user?.rol === "admin" && !isGlobalAdmin(req.user)) {
      const adminCountry = getAdminCountry(req.user);
      if (!adminCountry) return res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
      filtro.pais = adminCountry;
    }
    const usuarios = await Usuario.find(filtro).select("-password").sort({ createdAt: -1 });
    return res.json({ success: true, total: usuarios.length, data: usuarios });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al obtener usuarios", error: "SERVER_ERROR" });
  }
};

export const getUsuariosByRol = async (req, res) => {
  try {
    const rolesValidos = ["admin", "ciudadano", "candidato"];
    if (!rolesValidos.includes(req.params.rol)) {
      return res.status(400).json({ success: false, message: "Rol inválido", error: "INVALID_ROLE" });
    }
    const filtro = { rol: req.params.rol };
    if (req.user?.rol === "admin" && !isGlobalAdmin(req.user)) {
      const adminCountry = getAdminCountry(req.user);
      if (!adminCountry) return res.status(403).json({ success: false, message: "Tu cuenta de administrador no tiene un país asignado.", error: "ADMIN_COUNTRY_REQUIRED" });
      filtro.pais = adminCountry;
    }
    const usuarios = await Usuario.find(filtro).select("-password").sort({ createdAt: -1 });
    return res.json({ success: true, total: usuarios.length, data: usuarios });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al obtener usuarios", error: "SERVER_ERROR" });
  }
};

export const getUsuarioById = async (req, res) => {
  try {
    const usuario = await Usuario.findById(req.params.id).select("-password");
    if (!usuario) {
      return res.status(404).json({ success: false, message: "Usuario no encontrado", error: "NOT_FOUND" });
    }
    if (req.user?.rol === "admin" && !ensureSameCountry(req, res, usuario)) return;
    return res.json({ success: true, data: usuario });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al obtener usuario", error: "SERVER_ERROR" });
  }
};

export const updateUsuario = async (req, res) => {
  try {
    const actual = await Usuario.findById(req.params.id);
    if (!actual) {
      return res.status(404).json({ success: false, message: "Usuario no encontrado", error: "NOT_FOUND" });
    }
    if (req.user?.rol === "admin" && !ensureSameCountry(req, res, actual)) return;

    // Campos protegidos - no pueden actualizarse aquí
    delete req.body.password;
    delete req.body.googleId;
    delete req.body.esGoogleAuth;
    delete req.body.rol;
    if (!isGlobalAdmin(req.user)) {
      delete req.body.pais;
      delete req.body.idPais;
    }

    const usuario = await Usuario.findByIdAndUpdate(
      req.params.id,
      { $set: req.body },
      { new: true, runValidators: true },
    ).select("-password");

    return res.json({ success: true, message: "Usuario actualizado correctamente", data: usuario });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al actualizar usuario", error: "SERVER_ERROR" });
  }
};

export const desactivarUsuario = async (req, res) => {
  try {
    const actual = await Usuario.findById(req.params.id);
    if (!actual) {
      return res.status(404).json({ success: false, message: "Usuario no encontrado", error: "NOT_FOUND" });
    }
    if (req.user?.rol === "admin" && !ensureSameCountry(req, res, actual)) return;

    const usuario = await Usuario.findByIdAndUpdate(
      req.params.id,
      { activo: false, estado: "bloqueado" },
      { new: true },
    ).select("-password");

    return res.json({ success: true, message: "Usuario desactivado correctamente", data: usuario });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al desactivar usuario", error: "SERVER_ERROR" });
  }
};

export const deleteUsuario = async (req, res) => {
  try {
    const usuario = await Usuario.findById(req.params.id);
    if (!usuario) {
      return res.status(404).json({ success: false, message: "Usuario no encontrado", error: "NOT_FOUND" });
    }
    if (req.user?.rol === "admin" && !ensureSameCountry(req, res, usuario)) return;

    // Proteger contra auto-eliminación
    if (req.user._id.toString() === req.params.id) {
      return res.status(400).json({ success: false, message: "No puedes eliminar tu propia cuenta", error: "SELF_DELETE" });
    }

    // Proteger admin fijo nunca se puede eliminar desde la app
    if (usuario.esAdminFijo) {
      return res.status(403).json({ success: false, message: "Esta cuenta está protegida y no puede eliminarse.", error: "PROTECTED_ACCOUNT" });
    }

    await Usuario.findByIdAndDelete(req.params.id);
    return res.json({ success: true, message: "Usuario eliminado correctamente" });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error al eliminar usuario", error: "SERVER_ERROR" });
  }
};

export default {
  getUsuarios,
  getUsuariosByRol,
  getUsuarioById,
  updateUsuario,
  desactivarUsuario,
  deleteUsuario,
};
