import { useState, useEffect, useCallback } from "react";
import { verifyToken, logout as logoutRequest } from "@/api/auth";
import { AuthContext } from "./authContext";

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const clearSession = useCallback(() => {
    localStorage.removeItem("user");
    setUser(null);
    setIsAuthenticated(false);
  }, []);

  // ── Verificar autenticación al cargar ───────────────────────────────
  const checkAuth = useCallback(async () => {
    const savedUser = localStorage.getItem("user");
    if (!savedUser) {
      clearSession();
      setLoading(false);
      return;
    }
    try {
      // La cookie httpOnly no es legible desde JS — siempre se pregunta
      // al backend, que la valida automáticamente si existe.
      const response = await verifyToken();

      const userData = response?.data?.usuario || response?.usuario;

      if (userData) {
        localStorage.setItem("user", JSON.stringify(userData));
        setUser(userData);
        setIsAuthenticated(true);
      } else {
        clearSession();
      }
    } catch {
      // Token inválido o expirado — limpiar sesión
      clearSession();
    } finally {
      setLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  const login = useCallback((userData) => {
    if (!userData) return;

    localStorage.setItem("user", JSON.stringify(userData));
    // El token vive solo en la cookie httpOnly, nunca en JS.

    setUser(userData);
    setIsAuthenticated(true);
  }, []);

  // ── Logout ──────────────────────────────────────────────────────────
  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } catch {
      // Incluso si el backend no responde, se cierra la sesión localmente.
    } finally {
      clearSession();
    }
  }, [clearSession]);

  // ── Actualizar datos del usuario ────────────────────────────────────
  const updateUser = useCallback((updatedData) => {
    if (!updatedData) return;
    setUser((prev) => {
      const newData = { ...prev, ...updatedData };
      localStorage.setItem("user", JSON.stringify(newData));
      return newData;
    });
  }, []);

  const value = {
    user,
    isAuthenticated,
    loading,
    login,
    logout,
    updateUser,
    checkAuth,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
