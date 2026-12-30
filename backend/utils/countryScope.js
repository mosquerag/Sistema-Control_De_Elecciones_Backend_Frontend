export const normalizeCountry = (value) =>
  String(value || "")
    .trim()
    .toLowerCase();

export const sameCountry = (a, b) =>
  Boolean(normalizeCountry(a)) && normalizeCountry(a) === normalizeCountry(b);

export const getCountryId = (value) => {
  if (!value) return null;
  if (typeof value === "object" && value._id) return String(value._id);
  return String(value);
};

export const electionMatchesCountry = (eleccion, countryName, countryId = null) => {
  if (!eleccion) return false;

  if (countryName && (
    sameCountry(eleccion.pais, countryName) ||
    sameCountry(eleccion.paisPrincipal, countryName)
  )) {
    return true;
  }

  const electionCountryId = getCountryId(eleccion.idPais);
  const requestedCountryId = getCountryId(countryId);
  return Boolean(electionCountryId && requestedCountryId && electionCountryId === requestedCountryId);
};

export const isGlobalAdmin = (user) =>
  user?.rol === "admin" && user?.esAdminFijo === true && !user?.pais;

export const getAdminCountry = (user) => {
  if (!user || user.rol !== "admin" || isGlobalAdmin(user)) return null;
  return user.pais || null;
};

export const requireAdminCountry = (req, res) => {
  const country = getAdminCountry(req.user);
  if (req.user?.rol === "admin" && !isGlobalAdmin(req.user) && !country) {
    res.status(403).json({
      success: false,
      message: "Tu cuenta de administrador no tiene un país asignado. Contacta a un administrador principal.",
      error: "ADMIN_COUNTRY_REQUIRED",
    });
    return null;
  }
  return country;
};

export const countryMismatch = (res, message = "No puedes acceder a registros de otro país.") =>
  res.status(403).json({
    success: false,
    message,
    error: "COUNTRY_MISMATCH",
  });
