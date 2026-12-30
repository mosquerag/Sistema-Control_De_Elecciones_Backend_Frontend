import mongoose from "mongoose";

const eleccionSchema = new mongoose.Schema(
  {
    titulo: {
      type: String,
      required: [true, "El título es obligatorio"],
      trim: true,
      minlength: [5, "El título debe tener al menos 5 caracteres"],
      maxlength: [200, "El título no puede exceder 200 caracteres"],
    },
    descripcion: {
      type: String,
      trim: true,
      maxlength: [1000, "La descripción no puede exceder 1000 caracteres"],
    },
    idTipoEleccion: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TipoEleccion",
      required: [true, "El tipo de elección es obligatorio"],
    },
    fechaInicio: {
      type: Date,
      required: [true, "La fecha de inicio es obligatoria"],
    },
    fechaFin: {
      type: Date,
      required: [true, "La fecha de fin es obligatoria"],
      validate: {
        validator: function (value) {
          return value > this.fechaInicio;
        },
        message: "La fecha de fin debe ser posterior a la fecha de inicio",
      },
    },
    estado: {
      type: String,
      enum: {
        values: [
          "proxima",
          "abierta_postulacion",
          "en_votacion",
          "finalizada",
          "cancelada",
        ],
        message: "Estado inválido",
      },
      default: "proxima",
    },
    activa: {
      type: Boolean,
      default: true,
    },
    totalVotantes: {
      type: Number,
      default: 0,
      min: [0, "El total de votantes no puede ser negativo"],
    },
    abiertaPostulacion: {
      type: Boolean,
      default: false,
    },
    // País propietario/administrativo de la elección (aislamiento por país).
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
    alcance: {
      type: String,
      enum: ["nacional", "internacional", "global"],
      default: "nacional",
      trim: true,
    },
    paisPrincipal: {
      type: String,
      trim: true,
      default: null,
    },
    paisesElegibles: [{
      type: String,
      trim: true,
    }],
    zonaHoraria: {
      type: String,
      trim: true,
      default: "UTC",
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

eleccionSchema.index({ activa: 1 });
eleccionSchema.index({ estado: 1 });
eleccionSchema.index({ fechaInicio: 1, fechaFin: 1 });
eleccionSchema.index({ idTipoEleccion: 1 });
eleccionSchema.index({ pais: 1, activa: 1 });
eleccionSchema.index({ titulo: 1, pais: 1 }, { unique: true });

eleccionSchema.pre("validate", function (next) {
  // Compatibilidad: el país administrativo también es el país principal por defecto.
  if (this.pais && !this.paisPrincipal) {
    this.paisPrincipal = this.pais;
  }
  if (!this.pais && this.paisPrincipal) {
    this.pais = this.paisPrincipal;
  }
  next();
});

eleccionSchema.methods.estaEnCurso = function () {
  const ahora = new Date();
  return (
    ahora >= this.fechaInicio &&
    ahora <= this.fechaFin &&
    this.estado === "en_votacion"
  );
};

eleccionSchema.methods.haFinalizado = function () {
  return this.estado === "finalizada" || new Date() > this.fechaFin;
};

eleccionSchema.methods.aceptaCandidatos = function () {
  return (
    this.abiertaPostulacion &&
    this.activa &&
    this.estado === "abierta_postulacion"
  );
};

eleccionSchema.methods.permiteParticipar = function (paisCiudadano) {
  if (!this.alcance) return false;
  if (this.alcance === "global") {
    return true;
  }
  if (this.alcance === "nacional") {
    return Boolean(paisCiudadano) && Boolean(this.paisPrincipal) &&
      String(paisCiudadano).trim().toLowerCase() ===
        String(this.paisPrincipal).trim().toLowerCase();
  }
  if (!Array.isArray(this.paisesElegibles) || this.paisesElegibles.length === 0) {
    return false;
  }
  return this.paisesElegibles.some(
    (pais) => String(pais).trim().toLowerCase() === String(paisCiudadano || "").trim().toLowerCase(),
  );
};

eleccionSchema.statics.obtenerActivas = async function () {
  const ahora = new Date();
  return await this.find({
    activa: true,
    fechaInicio: { $lte: ahora },
    fechaFin: { $gte: ahora },
    estado: "en_votacion",
  }).populate("idTipoEleccion");
};

export default mongoose.model("Eleccion", eleccionSchema);
