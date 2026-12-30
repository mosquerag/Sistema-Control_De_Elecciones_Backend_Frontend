export const getInitials = (nombre) => {
  if (!nombre) return "?";
  const palabras = nombre.trim().split(" ").filter(Boolean);
  if (palabras.length === 0) return "?";
  if (palabras.length === 1) return palabras[0].charAt(0).toUpperCase();
  return (palabras[0].charAt(0) + palabras[1].charAt(0)).toUpperCase();
};
