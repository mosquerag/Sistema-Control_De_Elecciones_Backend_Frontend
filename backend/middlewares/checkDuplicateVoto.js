import Voto from "../models/Voto.js";

export const checkDuplicateVoto = async (req, res, next) => {
  try {
    // Validar que exista el usuario autenticado
    if (!req.user || !req.user._id) {
      return res.status(401).json({
        success: false,
        message: 'Usuario no autenticado.',
        error: 'NOT_AUTHENTICATED',
      });
    }

    // Obtener datos necesarios
    const { idEleccion } = req.body;
    const idCiudadano = req.user._id;

    // Validar que se haya proporcionado la elección
    if (!idEleccion) {
      return res.status(400).json({
        success: false,
        message: 'El ID de la elección es obligatorio.',
        error: 'MISSING_ELECTION_ID',
      });
    }

    // Buscar si ya existe un voto
    const votoExistente = await Voto.findOne({
      idCiudadano,
      idEleccion,
    });

    // Si ya votó, bloquear
    if (votoExistente) {
      return res.status(400).json({
        success: false,
        message: 'Ya has votado en esta elección.',
        error: 'DUPLICATE_VOTE',
        data: {
          fechaVoto: votoExistente.fechaVoto,
          idEleccion: votoExistente.idEleccion,
        },
      });
    }

    next();
  } catch (error) {
    console.error('❌ Error en checkDuplicateVoto:', error.message);
    res.status(500).json({
      success: false,
      message: 'Error al verificar voto duplicado.',
      error: 'SERVER_ERROR',
    });
  }
};

/**
 * Exportación por defecto
 */
export default checkDuplicateVoto;

