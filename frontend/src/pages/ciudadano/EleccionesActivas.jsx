import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { getEleccionesCiudadano } from "@/api/elecciones";
import { checkVoto } from "@/api/votos";
import Loader from "@/components/common/Loader";
import EmptyState from "@/components/common/EmptyState";
import PageHeader from "@/components/common/PageHeader";
import Button from "@/components/common/Button";
import StatusBadge from "@/components/common/StatusBadge";
import { manejarErrorApi } from "@/utils/alertas";
import { Vote, Calendar, Users } from "lucide-react";
import { formatDate, isEleccionActiva } from "@/utils/formatDate";
import FilterBar from "@/components/common/FilterBar";
import { useAuth } from "@/hooks/useAuth";

const EleccionesActivas = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [elecciones, setElecciones] = useState([]);
  const [votosMap, setVotosMap] = useState({});
  const [loading, setLoading] = useState(true);

  const [searchTerm, setSearchTerm] = useState("");
  const [filterEstado, setFilterEstado] = useState("todos");
  const [filterFecha, setFilterFecha] = useState("todas");

  useEffect(() => {
    const cargarDatos = async () => {
      try {
        // const res = await getEleccionesActivas();
        const res = await getEleccionesCiudadano();
        const lista = res.data?.data || res.data || [];
        setElecciones(lista);

        const checks = await Promise.allSettled(
          lista.map((e) => checkVoto(e._id)),
        );
        const mapa = {};
        checks.forEach((r, i) => {
          mapa[lista[i]._id] =
            r.status === "fulfilled"
              ? (r.value.data?.data?.yaVoto ?? false)
              : false;
        });
        setVotosMap(mapa);
      } catch (error) {
        manejarErrorApi(error, "Error al cargar elecciones activas");
      } finally {
        setLoading(false);
      }
    };
    cargarDatos();
  }, []);

  const getEstadoCiudadano = (eleccion) => {
    const activa = isEleccionActiva(eleccion.fechaInicio, eleccion.fechaFin);
    const yaVoto = votosMap[eleccion._id] ?? false;
    if (yaVoto && !activa) return "votada_finalizada";
    if (yaVoto && activa) return "votada";
    if (!yaVoto && activa) return "pendiente";
    return "finalizada";
  };

  const filtrarPorFecha = (eleccion) => {
    if (filterFecha === "todas") return true;
    const ahora = new Date();
    const hoyUTC = `${ahora.getUTCFullYear()}-${String(ahora.getUTCMonth() + 1).padStart(2, "0")}-${String(ahora.getUTCDate()).padStart(2, "0")}`;
    const fi = new Date(eleccion.fechaInicio);
    const fechaInicioUTC = `${fi.getUTCFullYear()}-${String(fi.getUTCMonth() + 1).padStart(2, "0")}-${String(fi.getUTCDate()).padStart(2, "0")}`;
    if (filterFecha === "hoy") return fechaInicioUTC === hoyUTC;
    const hoyDate = new Date(`${hoyUTC}T00:00:00.000Z`);
    const inicioDate = new Date(`${fechaInicioUTC}T00:00:00.000Z`);
    if (filterFecha === "semana") {
      const limite = new Date(hoyDate);
      limite.setUTCDate(limite.getUTCDate() + 7);
      return inicioDate >= hoyDate && inicioDate <= limite;
    }
    if (filterFecha === "mes") {
      const limite = new Date(hoyDate);
      limite.setUTCMonth(limite.getUTCMonth() + 1);
      return inicioDate >= hoyDate && inicioDate <= limite;
    }
    return true;
  };

  const eleccionesFiltradas = elecciones.filter((eleccion) => {
    const matchSearch =
      searchTerm === "" ||
      eleccion.titulo?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      eleccion.descripcion?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchEstado =
      filterEstado === "todos" || getEstadoCiudadano(eleccion) === filterEstado;
    return matchSearch && matchEstado && filtrarPorFecha(eleccion);
  });

  if (loading) return <Loader fullScreen />;

  return (
    <>
      <PageHeader
        title={"Elecciones Activas"}
        description={"Ver elecciones disponibles y emitir tu voto"}
      />

      <FilterBar
        showSearch={true}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder={"Buscar por título o tipo..."}
        searchLabel={"Buscar"}
        showFirstSelect={true}
        firstSelectValue={filterEstado}
        onFirstSelectChange={setFilterEstado}
        firstSelectOptions={[
          { value: "todos", label: "Todos los estados" },
          { value: "pendiente", label: "Pendientes por votar" },
          { value: "votada", label: "Votadas (activas)" },
          { value: "votada_finalizada", label: "Votadas (finalizadas)" },
          { value: "finalizada", label: "Finalizadas sin votar" },
        ]}
        firstSelectLabel="Estado"
        showSecondSelect={true}
        secondSelectValue={filterFecha}
        onSecondSelectChange={setFilterFecha}
        secondSelectOptions={[
          { value: "todas", label: "Todas las fechas" },
          { value: "hoy", label: "Hoy" },
          { value: "semana", label: "Próximos 7 días" },
          { value: "mes", label: "Próximo mes" },
        ]}
        secondSelectLabel="Fecha"
        filteredCount={eleccionesFiltradas.length}
        totalCount={elecciones.length}
        itemLabel="elecciones"
        onClearFilters={() => {
          setSearchTerm("");
          setFilterEstado("todos");
          setFilterFecha("todas");
        }}
      />

      {elecciones.length === 0 ? (
        <EmptyState
          icon={Vote}
          title={"Sin resultados"}
          description={"Intenta con otros criterios de búsqueda"}
        />
      ) : eleccionesFiltradas.length === 0 ? (
        <EmptyState
          title={"Sin resultados"}
          description={"Intenta con otros criterios de búsqueda"}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {eleccionesFiltradas.map((eleccion) => {
            const activa = isEleccionActiva(
              eleccion.fechaInicio,
              eleccion.fechaFin,
            );
            const yaVoto = votosMap[eleccion._id] ?? false;

            return (
              <div
                key={eleccion._id}
                className={`bg-white dark:bg-slate-800 rounded-2xl p-5 shadow-sm
                  hover:shadow-md transition-all duration-200 flex flex-col gap-4
                  border-2 ${
                    // yaVoto
                    //   ? "border-green-400 dark:border-green-600"
                    //   : "border-amber-400 dark:border-amber-500"
                    yaVoto && !activa
                      ? "border-red-400 dark:border-red-500 !bg-red-300 dark:!bg-red-900/40" // votó + finalizada → rojo
                      : yaVoto && activa
                        ? " !bg-green-300 dark:!bg-green-900/40 border-green-400 dark:border-green-600 " // votó + activa → verde
                        : "border-yellow-200 dark:border-yellow-800 !bg-yellow-100 dark:!bg-yellow-900/40" // no ha votado → amarillo
                  }`}
              >
                {/* Header */}
                <div className="flex justify-between items-start gap-3">
                  <h3 className="text-base font-bold text-gray-800 dark:text-white leading-snug flex-1">
                    {eleccion.titulo}
                  </h3>
                  <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                    <StatusBadge status={activa ? "activa" : "finalizada"} />
                    {yaVoto ? (
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-green-200 dark:bg-green-900/40 text-green-800 dark:text-green-300">
                        Ya votaste
                      </span>
                    ) : activa ? (
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-yellow-200 dark:bg-yellow-500/60 text-yellow-800 dark:text-yellow-300">
                        Pendiente por votar
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Descripción */}
                {eleccion.descripcion && (
                  <p className="text-sm text-gray-600 dark:text-gray-300 line-clamp-2">
                    {eleccion.descripcion}
                  </p>
                )}

                {/* Info */}
                <div className="space-y-1.5 text-sm text-gray-600 dark:text-gray-300">
                  <p className="flex items-center gap-2">
                    <span className="font-medium text-gray-700 dark:text-gray-200">
                      País:
                    </span>
                    {eleccion.pais || eleccion.paisPrincipal || user?.pais || "-"}
                  </p>
                  <p className="flex items-center gap-2">
                    <span className="font-medium text-gray-700 dark:text-gray-200">
                      Tipo:
                    </span>
                    {eleccion.idTipoEleccion?.nombre || "N/A"}
                  </p>
                  <p className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-gray-400 flex-shrink-0" />
                    <span>{formatDate(eleccion.fechaInicio)}</span>
                    <span className="text-gray-400">→</span>
                    <span>{formatDate(eleccion.fechaFin)}</span>
                  </p>
                </div>

                {/* Divider */}
                <div className="border-t border-gray-100 dark:border-slate-700" />

                {/* Acción */}
                {!yaVoto && activa ? (
                  <Button
                    variant=""
                    onClick={() => navigate(`/ciudadano/votar/${eleccion._id}`)}
                    className="w-full"
                  >
                    Votar Ahora
                  </Button>
                ) : (
                  <Button
                    variant="info"
                    onClick={() =>
                      navigate(`/ciudadano/resultados/${eleccion._id}`)
                    }
                    className="w-full"
                  >
                    Ver Resultados
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
};

export default EleccionesActivas;
