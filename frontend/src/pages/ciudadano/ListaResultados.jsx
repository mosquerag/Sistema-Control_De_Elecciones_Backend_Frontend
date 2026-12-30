import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { getElecciones } from "@/api/elecciones";
import { manejarErrorApi } from "@/utils/alertas";
import Loader from "@/components/common/Loader";
import EmptyState from "@/components/common/EmptyState";
import { formatDate } from "@/utils/formatDate";
import { BarChart3 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

const ListaResultados = () => {
  const { user } = useAuth();
  const [elecciones, setElecciones] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const cargarElecciones = async () => {
      try {
        const res = await getElecciones();
        const lista = res.data?.data || res.data || [];
        const filtradas = Array.isArray(lista)
          ? lista.filter((e) => {
              if (!user?.pais) return true;
              const paisEleccion = e.pais || e.paisPrincipal;
              return !paisEleccion || String(paisEleccion).trim().toLowerCase() === String(user.pais).trim().toLowerCase();
            })
          : [];
        setElecciones(filtradas);
      } catch (error) {
        manejarErrorApi(error, "Error al cargar elecciones");
      } finally {
        setLoading(false);
      }
    };
    cargarElecciones();
  }, [user?.pais]);

  if (loading) return <Loader fullScreen />;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900 py-8 px-4">
      <div className="max-w-6xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl md:text-4xl font-bold text-gray-800 dark:text-white mb-2 flex items-center gap-3">
            <BarChart3 className="w-9 h-9 text-blue-600" aria-hidden="true" />
            Resultados Públicos
          </h1>
          <p className="text-gray-500 dark:text-gray-400">
            Consulta los resultados de todas las elecciones
          </p>
        </div>

        {elecciones.length === 0 ? (
          <div className="text-center py-16">
            <EmptyState
              icon={BarChart3}
              title="No hay elecciones disponibles"
              description="Los resultados aparecerán aquí cuando las elecciones finalicen"
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {elecciones.map((eleccion) => (
              <div
                key={eleccion._id}
                className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-gray-200
                           dark:border-gray-700 p-6 border-l-4 border-l-green-500
                           hover:shadow-md transition-shadow"
              >
                <h2 className="text-xl font-bold text-gray-800 dark:text-white mb-2">
                  {eleccion.titulo}
                </h2>
                <p className="text-gray-500 dark:text-gray-400 text-sm mb-4">
                  {eleccion.descripcion}
                </p>

                <div className="space-y-1.5 text-sm text-gray-600 dark:text-gray-300 mb-5">
                  <p>
                    <span className="font-semibold">País:</span>{" "}
                    {eleccion.pais || eleccion.paisPrincipal || user?.pais || "-"}
                  </p>
                  <p>
                    <span className="font-semibold">Tipo:</span>{" "}
                    {eleccion.idTipoEleccion?.nombre || "N/A"}
                  </p>
                  <p>
                    <span className="font-semibold">Inicio:</span>{" "}
                    {formatDate(eleccion.fechaInicio)}
                  </p>
                  <p>
                    <span className="font-semibold">Fin:</span>{" "}
                    {formatDate(eleccion.fechaFin)}
                  </p>
                  <p>
                    <span className="font-semibold">Total Votantes:</span>{" "}
                    <span className="text-green-600 dark:text-green-400 font-bold">
                      {eleccion.totalVotantes || 0}
                    </span>
                  </p>
                </div>

                <button
                  onClick={() =>
                    navigate(`/ciudadano/resultados/${eleccion._id}`)
                  }
                  className="w-full bg-green-600 hover:bg-green-700 text-white
                             py-2.5 px-4 rounded-xl font-semibold text-sm
                             transition-colors duration-200 flex items-center justify-center gap-2"
                >
                  <BarChart3 className="w-4 h-4 inline mr-1" aria-hidden="true" />
                  Ver Resultados
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default ListaResultados;
