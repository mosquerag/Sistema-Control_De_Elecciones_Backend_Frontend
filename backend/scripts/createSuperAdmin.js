import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import Usuario from "../models/Usuario.js";

dotenv.config();

// ⚠️ Cambia estos 3 valores antes de correr el script
const EMAIL_FIJO = "admin@votesecure.org";
const PASSWORD_FIJO = "AdminPrincipal39057@";
const NOMBRE_FIJO = "Administrador Principal";

async function crearSuperAdmin() {
  try {
    await mongoose.connect(process.env.MONGO);
    console.log("Conectado a MongoDB");

    const existente = await Usuario.findOne({ email: EMAIL_FIJO });
    if (existente) {
      console.log("El admin fijo ya existe, no se creó de nuevo.");
      process.exit(0);
    }

    const hash = await bcrypt.hash(PASSWORD_FIJO, 12);

    await Usuario.create({
      nombre: NOMBRE_FIJO,
      email: EMAIL_FIJO,
      password: hash,
      rol: "admin",
      estado: "activo",
      activo: true,
      esAdminFijo: true, // marca de protección
    });

    console.log("✅ Admin fijo creado:", EMAIL_FIJO);
    process.exit(0);
  } catch (error) {
    console.error("Error creando admin fijo:", error.message);
    process.exit(1);
  }
}

crearSuperAdmin();