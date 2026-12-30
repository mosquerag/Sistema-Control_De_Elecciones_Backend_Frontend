import API from './axios';

export const getElecciones = (params = {}) => API.get('/elecciones', { params });
export const getEleccionesActivas = (params = {}) => API.get('/elecciones/activas', { params });
export const getEleccionById = (id) => API.get(`/elecciones/${id}`);
export const createEleccion = (data) => API.post('/elecciones', data);
export const updateEleccion = (id, data) => API.put(`/elecciones/${id}`, data);
export const deleteEleccion = (id) => API.delete(`/elecciones/${id}`);
export const desactivarEleccion = (id) => API.patch(`/elecciones/${id}/desactivar`);
export const getEleccionesCiudadano = () => API.get('/elecciones/ciudadano');