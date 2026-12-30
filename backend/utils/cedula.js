export const normalizarCedula = (valor) => {
  if (typeof valor !== "string") return "";
  return valor.replace(/\D/g, "");
};

export const validarCedula = (valor) => /^\d{11}$/.test(normalizarCedula(valor));
