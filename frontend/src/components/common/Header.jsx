import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle, Menu, X } from "lucide-react";
import { HashLink } from "react-router-hash-link";
import Button from "./Button.jsx";
import ThemeToggle from "../ThemeToggle";
import MobileMenu from "./MobileMenu";

function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <header
      className="bg-white  dark:bg-black
                       text-blue-900 dark:text-white
                       shadow-md sticky top-0 z-50
                       transition-all duration-300
                       border-b-2 border-slate-100 dark:border-slate-800"
    >
      <div className="flex justify-between items-center py-2 px-4">
        {/* Logo */}
        <div className="flex items-center space-x-2">
          <CheckCircle className="w-8 h-8 text-blue-600  dark:text-blue-400" aria-hidden="true" />
          <span className="text-2xl font-bold text-blue-900  dark:text-blue-400">
            {"VoteSecure"}
          </span>
        </div>

        {/* Navegación escritorio */}
        <nav className="hidden md:flex items-center space-x-4" aria-label={"Menú"}>
          <HashLink smooth to="/#inicio">
            <Button text={"Inicio"} className="!bg-blue-800 dark:!bg-blue-900 border border-blue-600 dark:border-blue-900 hover:bg-slate-300 dark:hover:bg-slate-700" />
          </HashLink>
          <HashLink smooth to="/#caracteristicas">
            <Button text={"Características"} className="!bg-blue-800 dark:!bg-blue-900 border border-blue-600 dark:border-blue-900 hover:bg-slate-300 dark:hover:bg-slate-700" />
          </HashLink>
          <HashLink smooth to="/#contacto">
            <Button text={"Contacto"} className="!bg-blue-800 dark:!bg-blue-900 border border-blue-600 dark:border-blue-900 hover:bg-slate-300 dark:hover:bg-slate-700" />
          </HashLink>
          <HashLink smooth to="/Registrarse">
            <Button text={"Registrarse"} className="!bg-blue-800 dark:!bg-blue-900 border border-blue-600 dark:border-blue-900 hover:bg-slate-300 dark:hover:bg-slate-700" />
          </HashLink>
          <Link to="/Iniciosesion">
            <Button text={"Iniciar Sesión"} className="!bg-blue-800 dark:!bg-blue-900 border border-blue-600 dark:border-blue-900 hover:bg-slate-300 dark:hover:bg-slate-700" />
          </Link>

          {/* variant="pill" por defecto — estilo del Header público */}
          <div className="flex items-center gap-2">
            <ThemeToggle />
          </div>
        </nav>

        {/* Ícono menú móvil */}
        <button
          type="button"
          onClick={() => setMenuOpen(!menuOpen)}
          className="md:hidden text-blue-900 dark:text-blue-400 cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          aria-expanded={menuOpen}
          aria-label={menuOpen ? "Cerrar menú" : "Abrir menú"}
        >
          {menuOpen ? <X className="w-6 h-6" aria-hidden="true" /> : <Menu className="w-6 h-6" aria-hidden="true" />}
        </button>
      </div>

      <MobileMenu menuOpen={menuOpen} setMenuOpen={setMenuOpen} />
    </header>
  );
}

export default Header;
