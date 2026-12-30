import mongoose from "mongoose";

const tipoEleccionSchema = new mongoose.Schema(
  {
    nombre: {
      type: String,
      required: [true, "El nombre es obligatorio"],
      trim: true,
      minlength: [3, "El nombre debe tener al menos 3 caracteres"],
      maxlength: [100, "El nombre no puede exceder 100 caracteres"],
    },
    descripcion: {
      type: String,
      trim: true,
      maxlength: [500, "La descripción no puede exceder 500 caracteres"],
    },
    pais: {
      type: String,
      required: [true, "El país es obligatorio"],
      trim: true,
      index: true,
    },
    idPais: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Pais",
      default: null,
    },
    creadoPor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Usuario",
      default: null,
    },
    activa: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

tipoEleccionSchema.index({ activa: 1 });
tipoEleccionSchema.index({ nombre: 1, pais: 1 }, { unique: true });

export default mongoose.model("TipoEleccion", tipoEleccionSchema);
