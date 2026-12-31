import mongoose from 'mongoose';

// ═══════════════════════════════════════════════════════════════════════
// CONFIGURACIÓN DE MONGOOSE
// ═══════════════════════════════════════════════════════════════════════

mongoose.set('strictQuery', false);
mongoose.set('bufferCommands', false);

if (process.env.MONGOOSE_DEBUG === 'true' && process.env.NODE_ENV === 'development') {
  mongoose.set('debug', true);
  console.log('🔍 Mongoose debug mode habilitado');
}

// ═══════════════════════════════════════════════════════════════════════
// OPCIONES DE CONEXIÓN
// ═══════════════════════════════════════════════════════════════════════

const options = {
  maxPoolSize: 10,
  minPoolSize: 2,
  serverSelectionTimeoutMS: 5000,
  socketTimeoutMS: 45000,
  autoIndex: process.env.NODE_ENV === 'development',
  w: 'majority',
  retryWrites: true,
  readPreference: 'primary',
};

// ═══════════════════════════════════════════════════════════════════════
// FUNCIÓN DE CONEXIÓN
// ═══════════════════════════════════════════════════════════════════════

const connectDB = async () => {
  try {
    if (!process.env.MONGO) {
      console.warn('⚠️ Variable MONGO no está definida — continuando sin conexión a MongoDB (algunas funciones no estarán disponibles).');
      return false;
    }

    console.log('🔄 Conectando a MongoDB...');
    
    const conn = await mongoose.connect(process.env.MONGO, options);

    console.log('✅ MongoDB conectado exitosamente');
    console.log(`📍 Host: ${conn.connection.host}`);
    console.log(`📊 Base de datos: ${conn.connection.name}`);
    console.log(`🔢 Puerto: ${conn.connection.port}`);
    
    if (process.env.NODE_ENV === 'development') {
      console.log(`🔗 Estado de conexión: ${mongoose.connection.readyState}`);
      console.log(`📦 Versión de Mongoose: ${mongoose.version}`);
    }

    return true;
  } catch (error) {
    console.warn('⚠️ MongoDB not connected — some features may not work:', error.message);
    return false;
  }
};

// ═══════════════════════════════════════════════════════════════════════
// EVENT LISTENERS DE MONGOOSE
// ═══════════════════════════════════════════════════════════════════════

mongoose.connection.on('connected', () => {
  console.log('🟢 Mongoose: Conectado a MongoDB');
});

mongoose.connection.on('error', (err) => {
  console.error('🔴 Mongoose: Error de conexión:', err.message);
});

mongoose.connection.on('disconnected', () => {
  console.log('🟡 Mongoose: Desconectado de MongoDB');
  
  if (process.env.NODE_ENV === 'production' && process.env.MONGO) {
    console.log('🔄 Intentando reconectar...');
    setTimeout(() => {
      mongoose.connect(process.env.MONGO, options).catch(() => {});
    }, 5000);
  }
});

mongoose.connection.on('reconnected', () => {
  console.log('🟢 Mongoose: Reconectado a MongoDB');
});

mongoose.connection.on('close', () => {
  console.log('⚫ Mongoose: Conexión cerrada');
});

// ═══════════════════════════════════════════════════════════════════════
// MANEJO DE CIERRE GRACEFUL
// ═══════════════════════════════════════════════════════════════════════

process.on('SIGINT', async () => {
  try {
    await mongoose.connection.close();
    console.log('🛑 Conexión a MongoDB cerrada por cierre de aplicación');
    process.exit(0);
  } catch (err) {
    console.error('❌ Error al cerrar conexión:', err);
    process.exit(1);
  }
});

// ═══════════════════════════════════════════════════════════════════════
// EXPORTACIÓN
// ═══════════════════════════════════════════════════════════════════════

export default connectDB;