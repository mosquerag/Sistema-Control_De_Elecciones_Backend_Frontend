/**
 * Normaliza las fechas de una elección a UTC:
 * - fechaInicio → 00:00:00.000 UTC
 * - fechaFin    → 23:59:59.999 UTC
 */
const normalizarFechaUTC = (fechaStr, finDeDia) => {
  if (
    typeof fechaStr === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(fechaStr)
  ) {
    const [year, month, day] = fechaStr.split("-").map(Number);
    return new Date(
      Date.UTC(year, month - 1, day, ...(finDeDia ? [23, 59, 59, 999] : [0, 0, 0, 0])),
    );
  }

  const fecha = new Date(fechaStr);
  return new Date(
    Date.UTC(
      fecha.getUTCFullYear(),
      fecha.getUTCMonth(),
      fecha.getUTCDate(),
      ...(finDeDia ? [23, 59, 59, 999] : [0, 0, 0, 0]),
    ),
  );
};

export const normalizarFechasEleccion = (req, res, next) => {
  try {
    if (req.body.fechaInicio) {
      req.body.fechaInicio = normalizarFechaUTC(req.body.fechaInicio, false);
    }
    if (req.body.fechaFin) {
      req.body.fechaFin = normalizarFechaUTC(req.body.fechaFin, true);
    }
    next();
  } catch (error) {
    console.error("❌ ERROR EN MIDDLEWARE normalizarFechasEleccion:", error.message);
    return res.status(400).json({
      success: false,
      message: "Error al procesar las fechas de la elección.",
      error: "INVALID_DATE_FORMAT",
    });
  }
};
