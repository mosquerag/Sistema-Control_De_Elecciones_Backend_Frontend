import mongoose from 'mongoose';

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// DEFINICIÃ“N DEL SCHEMA
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

const logSchema = new mongoose.Schema(
  {
    // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
    // INFORMACIÃ“N DE LA ACCIÃ“N
    // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

    /**
     * Tipo de acciÃ³n realizada
     * @required
     */
    accion: {
      type: String,
      required: [true, 'La acciÃ³n es obligatoria'],
      trim: true,
      enum: {
        values: [
          // AutenticaciÃ³n
          'login',
          'login_admin',
          'login_ciudadano',
          'login_candidato',
          'login_google',
          'logout',
          'registro',
          'registro_google',
          'registro_por_admin',   
          'cambiar_password',
          'intento_login_fallido',
          
          // AprobaciÃ³n
          'aprobar_usuario',
          'rechazar_usuario',
          'rechazar_usuario_notificacion',
          'bloquear_usuario',
          'desbloquear_usuario',
          
          // Perfil
          'actualizar_perfil',
          'actualizar_foto',
          
          // VotaciÃ³n
          'emitir_voto',
          'intento_voto_duplicado',
          
          // AdministraciÃ³n
          'crear_eleccion',
          'actualizar_eleccion',
          'eliminar_eleccion',
          'crear_candidato',
          'actualizar_candidato',
          'eliminar_candidato',
          'crear_usuario',
          'actualizar_usuario',
          'eliminar_usuario',
          
          // Sistema
          'error_sistema',
          'acceso_denegado',
          'accion_sospechosa',
        ],
        message: 'Tipo de acciÃ³n invÃ¡lido',
      },
    },

    /**
     * Tipo de usuario que realizÃ³ la acciÃ³n
     * @required
     */
    tipoUsuario: {
      type: String,
      required: [true, 'El tipo de usuario es obligatorio'],
      enum: {
        values: ['admin', 'ciudadano', 'candidato', 'sistema', 'anonimo'],
        message: 'Tipo de usuario invÃ¡lido',
      },
    },

    /**
     * Usuario que realizÃ³ la acciÃ³n
     * @optional (puede ser null para acciones del sistema o anÃ³nimas)
     * @ref Usuario
     */
    idUsuario: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Usuario',
      default: null,
    },

    /**
     * Usuario afectado por la acciÃ³n (si aplica)
     * @optional
     * @ref Usuario
     * 
     * Ejemplos:
     * - Admin aprueba a ciudadano â†’ idUsuarioAfectado = ciudadano
     * - Admin bloquea a candidato â†’ idUsuarioAfectado = candidato
     */
    idUsuarioAfectado: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Usuario',
      default: null,
    },

    /**
     * Detalles adicionales de la acciÃ³n (flexible)
     * @optional
     * 
     * Ejemplos:
     * - Login: { email, exito: true }
     * - AprobaciÃ³n: { nombre, cedula, motivoRechazo }
     * - Voto: { idEleccion, idCandidato }
     */
    detalles: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
    // INFORMACIÃ“N DE RASTREO
    // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

    /**
     * DirecciÃ³n IP desde donde se realizÃ³ la acciÃ³n
     * @optional
     */
    ipAddress: {
      type: String,
      default: null,
      trim: true,
    },

    /**
     * User Agent del navegador/dispositivo
     * @optional
     */
    userAgent: {
      type: String,
      default: null,
      trim: true,
    },

    /**
     * GeolocalizaciÃ³n aproximada (si estÃ¡ disponible)
     * @optional
     */
    geolocalizacion: {
      pais: { type: String, default: null },
      ciudad: { type: String, default: null },
      coordenadas: {
        latitud: { type: Number, default: null },
        longitud: { type: Number, default: null },
      },
    },

    // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
    // RESULTADO Y METADATA
    // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

    /**
     * Resultado de la acciÃ³n
     * @default exito
     * @enum exito, fallo, pendiente
     */
    resultado: {
      type: String,
      enum: {
        values: ['exito', 'fallo', 'pendiente'],
        message: 'Resultado invÃ¡lido',
      },
      default: 'exito',
    },

    /**
     * Mensaje de error (si la acciÃ³n fallÃ³)
     * @optional
     */
    mensajeError: {
      type: String,
      default: null,
      trim: true,
    },

    /**
     * DuraciÃ³n de la operaciÃ³n en milisegundos
     * @optional
     */
    duracion: {
      type: Number,
      default: null,
      min: 0,
    },

    /**
     * Nivel de severidad del log
     * @default info
     * @enum debug, info, warning, error, critical
     */
    severidad: {
      type: String,
      enum: {
        values: ['debug', 'info', 'warning', 'error', 'critical'],
        message: 'Severidad invÃ¡lida',
      },
      default: 'info',
    },

    /**
     * Metadatos adicionales del sistema
     * @optional
     */
    metadata: {
      version: { type: String, default: null },
      entorno: { type: String, default: process.env.NODE_ENV || 'development' },
      servidor: { type: String, default: null },
    },
  },
  {
    // Opciones del schema
    timestamps: true, // Agrega createdAt y updatedAt automÃ¡ticamente
    versionKey: false, // Desactiva __v
  }
);

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// ÃNDICES
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

// Ãndice para consultas por acciÃ³n
logSchema.index({ accion: 1 });

// Ãndice para consultas por usuario
logSchema.index({ idUsuario: 1 });

// Ãndice para consultas por usuario afectado
logSchema.index({ idUsuarioAfectado: 1 });

// Ãndice para consultas por fecha (mÃ¡s recientes primero)
logSchema.index({ createdAt: -1 });

// Ãndice para consultas por resultado
logSchema.index({ resultado: 1 });

// Ãndice para consultas por severidad
logSchema.index({ severidad: 1 });

// Ãndice para consultas por IP (detectar actividad sospechosa)
logSchema.index({ ipAddress: 1 });

// Ãndice compuesto para auditorÃ­as
logSchema.index({ accion: 1, tipoUsuario: 1, createdAt: -1 });

// Ãndice compuesto para errores
logSchema.index({ resultado: 1, severidad: 1, createdAt: -1 });

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// MÃ‰TODOS ESTÃTICOS
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

/**
 * Registra una acciÃ³n en el sistema
 * @param {Object} datos - Datos del log
 * @returns {Promise<Log>}
 */
logSchema.statics.registrar = async function (datos) {
  const log = new this(datos);
  return await log.save();
};

/**
 * Obtiene logs por usuario
 * @param {ObjectId} idUsuario - ID del usuario
 * @param {Number} limit - LÃ­mite de resultados
 * @returns {Promise<Array>}
 */
logSchema.statics.porUsuario = async function (idUsuario, limit = 50) {
  return await this.find({ idUsuario })
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate('idUsuarioAfectado', 'nombre email cedula');
};

/**
 * Obtiene logs de una acciÃ³n especÃ­fica
 * @param {String} accion - Tipo de acciÃ³n
 * @param {Number} limit - LÃ­mite de resultados
 * @returns {Promise<Array>}
 */
logSchema.statics.porAccion = async function (accion, limit = 100) {
  return await this.find({ accion })
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate('idUsuario', 'nombre email rol')
    .populate('idUsuarioAfectado', 'nombre email cedula');
};

/**
 * Obtiene logs de errores
 * @param {Number} limit - LÃ­mite de resultados
 * @returns {Promise<Array>}
 */
logSchema.statics.errores = async function (limit = 50) {
  return await this.find({ resultado: 'fallo' })
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate('idUsuario', 'nombre email rol');
};

/**
 * Obtiene logs crÃ­ticos
 * @param {Number} limit - LÃ­mite de resultados
 * @returns {Promise<Array>}
 */
logSchema.statics.criticos = async function (limit = 50) {
  return await this.find({ severidad: { $in: ['error', 'critical'] } })
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate('idUsuario', 'nombre email rol');
};

/**
 * Obtiene estadÃ­sticas de logs
 * @param {Date} desde - Fecha inicio
 * @param {Date} hasta - Fecha fin
 * @returns {Promise<Object>}
 */
logSchema.statics.estadisticas = async function (desde, hasta) {
  const query = {};
  
  if (desde || hasta) {
    query.createdAt = {};
    if (desde) query.createdAt.$gte = desde;
    if (hasta) query.createdAt.$lte = hasta;
  }

  const [porAccion, porResultado, porSeveridad, total] = await Promise.all([
    this.aggregate([
      { $match: query },
      { $group: { _id: '$accion', total: { $sum: 1 } } },
      { $sort: { total: -1 } },
    ]),
    this.aggregate([
      { $match: query },
      { $group: { _id: '$resultado', total: { $sum: 1 } } },
    ]),
    this.aggregate([
      { $match: query },
      { $group: { _id: '$severidad', total: { $sum: 1 } } },
    ]),
    this.countDocuments(query),
  ]);

  return {
    total,
    porAccion,
    porResultado,
    porSeveridad,
  };
};

/**
 * Detecta actividad sospechosa de una IP
 * @param {String} ipAddress - DirecciÃ³n IP
 * @param {Number} minutos - Ventana de tiempo (default: 15)
 * @returns {Promise<Object>}
 */
logSchema.statics.actividadSospechosa = async function (ipAddress, minutos = 15) {
  const desde = new Date();
  desde.setMinutes(desde.getMinutes() - minutos);

  const intentos = await this.countDocuments({
    ipAddress,
    accion: { $in: ['intento_login_fallido', 'acceso_denegado'] },
    createdAt: { $gte: desde },
  });

  return {
    ipAddress,
    intentos,
    sospechosa: intentos >= 5, // 5 o mÃ¡s intentos fallidos en 15 min
    desde,
  };
};

/**
 * Limpia logs antiguos (mÃ¡s de X dÃ­as)
 * @param {Number} dias - DÃ­as de antigÃ¼edad (default: 365)
 * @param {String} severidad - Solo limpiar logs de cierta severidad
 * @returns {Promise<Object>}
 */
logSchema.statics.limpiarAntiguos = async function (dias = 365, severidad = null) {
  const fecha = new Date();
  fecha.setDate(fecha.getDate() - dias);
  
  const query = {
    createdAt: { $lt: fecha },
  };

  // Solo limpiar logs de baja severidad
  if (severidad) {
    query.severidad = severidad;
  } else {
    query.severidad = { $in: ['debug', 'info'] };
  }

  return await this.deleteMany(query);
};

/**
 * Obtiene historial de un usuario especÃ­fico afectado
 * @param {ObjectId} idUsuario - ID del usuario
 * @returns {Promise<Array>}
 */
logSchema.statics.historialUsuario = async function (idUsuario) {
  return await this.find({
    $or: [
      { idUsuario },
      { idUsuarioAfectado: idUsuario },
    ],
  })
    .sort({ createdAt: -1 })
    .populate('idUsuario', 'nombre email rol')
    .populate('idUsuarioAfectado', 'nombre email rol');
};

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// MÃ‰TODOS DE INSTANCIA
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

/**
 * Verifica si el log representa un error
 * @returns {Boolean}
 */
logSchema.methods.esError = function () {
  return this.resultado === 'fallo' || ['error', 'critical'].includes(this.severidad);
};

/**
 * Obtiene un resumen legible del log
 * @returns {String}
 */
logSchema.methods.resumen = function () {
  const fecha = this.createdAt.toLocaleString('es-CO');
  return `[${fecha}] ${this.accion} - ${this.resultado} (${this.severidad})`;
};

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// EXPORTACIÃ“N DEL MODELO
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

export default mongoose.model('Log', logSchema);
