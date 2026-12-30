import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { ROUTES } from '@/utils/constants';
import { Vote } from 'lucide-react';

const Navbar = () => {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const rolLabel = user?.rol
    ? (({admin:"admin",ciudadano:"ciudadano",candidato:"candidato"})[user.rol] ?? user.rol)
    : '';

  return (
    <nav className="bg-primary text-white shadow-lg">
      <div className="container mx-auto px-4">
        <div className="flex justify-between items-center h-16">
          {/* Logo */}
          <Link to="/" className="text-2xl font-bold">
            <Vote className="w-5 h-5 inline mr-2" aria-hidden="true" />
            {"Sistema de Votaciones"}
          </Link>

          {/* Menu */}
          <div className="flex items-center gap-4">
            {isAuthenticated ? (
              <>
                <span className="text-sm">
                  Hola, <strong>{user?.nombre}</strong>
                </span>
                <span className="text-xs bg-white text-primary px-2 py-1 rounded">
                  {rolLabel}
                </span>
                <button
                  onClick={handleLogout}
                  className="bg-white text-primary px-4 py-2 rounded hover:bg-gray-100"
                >
                  {"Cerrar Sesión"}
                </button>
              </>
            ) : (
              <div className="flex gap-2">
                <Link
                  to={ROUTES.LOGIN_ADMIN}
                  className="px-4 py-2 rounded hover:bg-blue-600"
                >
                  {"Administrador"}
                </Link>
                <Link
                  to={ROUTES.LOGIN_CIUDADANO}
                  className="px-4 py-2 rounded hover:bg-blue-600"
                >
                  {"Ciudadano"}
                </Link>
                <Link
                  to={ROUTES.LOGIN_CANDIDATO}
                  className="px-4 py-2 rounded hover:bg-blue-600"
                >
                  {"Candidato"}
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
