import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useLocation } from "react-router-dom";
import Loader from "@/components/common/Loader";
import ActionCard from "@/components/common/ActionCard";
import WelcomeBanner from "@/components/common/WelcomeBanner";
import { ConfiguracionPerfil } from "../perfil/ConfiguracionPerfil";
import { alertaPerfilPendiente } from "@/utils/alertas";
import { ROUTES } from "@/utils/constants";
import { Vote, History } from "lucide-react";
const MENU_ITEMS = [
  {
    id: "elecciones",
    title: "Elecciones activas",
    description: "Participa en las elecciones disponibles",
    icon: <Vote className="w-5 h-5 md:w-6 md:h-6" />,
    route: ROUTES.ELECCIONES_ACTIVAS,
  },
  {
    id: "historial",
    title: "Historial de votos",
    description: "Revisa tu participación en elecciones anteriores",
    icon: <History className="w-5 h-5 md:w-6 md:h-6" />,
    route: ROUTES.HISTORIAL_VOTOS,
  },
];

export default function DashboardCiudadano() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const [mostrarConfig, setMostrarConfig] = useState(() =>
    Boolean(location.state?.abrirConfiguracion),
  );

  useEffect(() => {
    if (location.state?.abrirConfiguracion) {
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  const handleCloseConfig = () => {
    const userActual = JSON.parse(localStorage.getItem("user") || "{}");
    if (!userActual.perfilPendiente) {
      setMostrarConfig(false);
    } else {
      alertaPerfilPendiente(userActual.rol);
    }
  };

  if (loading) return <Loader />;

  return (
    <>
      <div className="p-2 md:p-4">
        <WelcomeBanner
          nombre={user?.nombre}
          subtitle={"Tu voz importa. ¡Ejercé tu derecho al voto!"}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
          {MENU_ITEMS.map((item) => (
            <ActionCard
              key={item.id}
              title={item.title}
              description={item.description}
              icon={item.icon}
              route={item.route}
            />
          ))}
        </div>
      </div>

      {mostrarConfig && <ConfiguracionPerfil onClose={handleCloseConfig} />}
    </>
  );
}
