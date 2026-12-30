import { useState, useEffect, useRef } from "react";
import Button from "./common/Button";
import Card from "./common/Card";
import Loader from "./common/Loader";
import EmptyState from "./common/EmptyState";
import Avatar from "./common/Avatar";
import { User, MapPin, Globe } from "lucide-react";
import { getPublicCandidatos } from "@/api/candidatos";
import { useAuth } from "@/hooks/useAuth";

const DEFAULT_COUNTRY = "Colombia";
const BASE_COUNTRIES = ["Colombia", "Estados Unidos", "Francia"];

const TIMEZONE_COUNTRY_MAP = {
  "America/Bogota": "Colombia",
  "America/New_York": "Estados Unidos",
  "America/Chicago": "Estados Unidos",
  "America/Denver": "Estados Unidos",
  "America/Los_Angeles": "Estados Unidos",
  "America/Detroit": "Estados Unidos",
  "America/Phoenix": "Estados Unidos",
  "America/Anchorage": "Estados Unidos",
  "Pacific/Honolulu": "Estados Unidos",
  "Europe/Paris": "Francia",
  "America/Mexico_City": "México",
  "America/Monterrey": "México",
  "America/Merida": "México",
  "America/Cancun": "México",
  "America/Chihuahua": "México",
  "America/Hermosillo": "México",
  "America/Mazatlan": "México",
  "America/Tijuana": "México",
  "America/Lima": "Perú",
  "America/Santiago": "Chile",
  "America/Guayaquil": "Ecuador",
  "America/Caracas": "Venezuela",
  "America/Montevideo": "Uruguay",
  "America/Panama": "Panamá",
  "America/Costa_Rica": "Costa Rica",
  "America/Guatemala": "Guatemala",
  "America/La_Paz": "Bolivia",
  "America/Asuncion": "Paraguay",
  "America/Santo_Domingo": "República Dominicana",
  "Europe/Madrid": "España",
};

const normalizeCountryKey = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

const detectCountryByTimeZone = () => {
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    if (TIMEZONE_COUNTRY_MAP[timeZone]) return TIMEZONE_COUNTRY_MAP[timeZone];
    if (timeZone.startsWith("America/Argentina/")) return "Argentina";
  } catch {
    // Si el navegador no expone zona horaria, se usa el país por defecto.
  }
  return DEFAULT_COUNTRY;
};

const getStoredUserCountry = () => {
  try {
    const raw = localStorage.getItem("user");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return typeof parsed?.pais === "string" && parsed.pais.trim()
      ? parsed.pais.trim()
      : null;
  } catch {
    return null;
  }
};

const resolveInitialCountry = (user) => {
  const sessionCountry =
    typeof user?.pais === "string" && user.pais.trim() ? user.pais.trim() : null;
  return sessionCountry || getStoredUserCountry() || detectCountryByTimeZone();
};

const buildCountryOptions = (paisesDisponibles, selectedCountry) => {
  const vistos = new Set();
  const opciones = [];
  const agregar = (valor) => {
    if (typeof valor !== "string") return;
    const limpio = valor.trim();
    const clave = normalizeCountryKey(limpio);
    if (!clave || vistos.has(clave)) return;
    vistos.add(clave);
    opciones.push(limpio);
  };

  [...paisesDisponibles, ...BASE_COUNTRIES, selectedCountry].forEach(agregar);
  return opciones.sort((a, b) =>
    a.localeCompare(b, "es", { sensitivity: "base" }),
  );
};

function ConoceCandidatos() {
  const { user } = useAuth();
  const [selectedCountry, setSelectedCountry] = useState(() =>
    resolveInitialCountry(user),
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const [candidates, setCandidates] = useState([]);
  const [paisesDisponibles, setPaisesDisponibles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const manualSelectionRef = useRef(false);

  // Si la sesión termina de validarse después del primer render y el visitante
  // no ha elegido país manualmente, se respeta el país de su cuenta.
  useEffect(() => {
    const userCountry =
      typeof user?.pais === "string" ? user.pais.trim() : "";
    if (userCountry && !manualSelectionRef.current) {
      setSelectedCountry((prev) =>
        normalizeCountryKey(prev) === normalizeCountryKey(userCountry)
          ? prev
          : userCountry,
      );
    }
  }, [user?.pais]);

  useEffect(() => {
    let cancelled = false;

    const cargarCandidatos = async () => {
      // Limpia la lista anterior antes de consultar el nuevo país
      setCandidates([]);
      setCurrentIndex(0);
      setIsAnimating(false);
      setError(null);
      setLoading(true);

      try {
        const response = await getPublicCandidatos(selectedCountry);
        if (cancelled) return;

        const payload = response.data || {};
        const lista = Array.isArray(payload.data) ? payload.data : [];
        const paises = Array.isArray(payload.paisesDisponibles)
          ? payload.paisesDisponibles
          : [];
        const claveSeleccionada = normalizeCountryKey(selectedCountry);

        // Salvaguarda adicional: jamás mostrar candidatos de otro país
        const formateados = lista
          .filter(
            (c) =>
              normalizeCountryKey(c.pais || selectedCountry) ===
              claveSeleccionada,
          )
          .map((c) => {
            const propuestas =
              typeof c.propuestas === "string"
                ? c.propuestas
                    .split("\n")
                    .map((p) => p.trim())
                    .filter(Boolean)
                    .slice(0, 3)
                : [];
            return {
              id: c._id,
              name: c.nombre,
              party: c.partido || "Independiente",
              position: c.idEleccion?.titulo || "Candidato",
              country: c.pais || selectedCountry,
              photo: c.fotoPerfil || null,
              proposals:
                propuestas.length > 0
                  ? propuestas
                  : ["Sin propuestas registradas"],
            };
          });

        setCandidates(formateados);
        setPaisesDisponibles(paises);
      } catch {
        if (cancelled) return;
        setError("No se pudieron cargar los candidatos");
        setCandidates([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    cargarCandidatos();
    return () => {
      cancelled = true;
    };
  }, [selectedCountry, reloadKey]);

  useEffect(() => {
    if (candidates.length === 0) return;
    const interval = setInterval(() => {
      setIsAnimating(true);
      setTimeout(() => {
        setCurrentIndex((prev) => (prev + 1) % candidates.length);
        setIsAnimating(false);
      }, 300);
    }, 10000);
    return () => clearInterval(interval);
  }, [candidates.length]);

  const handleCountryChange = (e) => {
    manualSelectionRef.current = true;
    setSelectedCountry(e.target.value);
  };

  const goTo = (fn) => {
    setIsAnimating(true);
    setTimeout(() => {
      setCurrentIndex(fn);
      setIsAnimating(false);
    }, 300);
  };

  const countryOptions = buildCountryOptions(
    paisesDisponibles,
    selectedCountry,
  );
  const current = candidates[currentIndex] || candidates[0];

  const MAX_DOTS = 5;
  const totalDots = Math.min(MAX_DOTS, candidates.length);
  const dotStart = Math.max(
    0,
    Math.min(
      currentIndex - Math.floor(MAX_DOTS / 2),
      candidates.length - MAX_DOTS,
    ),
  );
  const visibleDots = Array.from({ length: totalDots }, (_, i) => dotStart + i);

  return (
    <div id="conoce-candidatos" className="w-full flex flex-col">
      {/* Header — siempre visible para poder cambiar de país en cualquier estado */}
      <div className="bg-gradient-to-br bg-blue-950 dark:bg-slate-800 text-center py-10 px-4">
        <h1 className="text-4xl md:text-5xl font-bold text-white tracking-tight mb-2">
          Conoce a los Candidatos
        </h1>
        <p className="text-gray-100 dark:text-blue-400 text-sm uppercase tracking-widest font-medium">
          {loading
            ? `Consultando candidatos en ${selectedCountry}`
            : `${candidates.length} ${
                candidates.length === 1
                  ? "candidato registrado"
                  : "candidatos registrados"
              } en ${selectedCountry}`}
        </p>

        {/* Selector discreto de país (sin opción "Todos") */}
        <div className="mt-5 flex items-center justify-center gap-2">
          <label
            htmlFor="conoce-candidatos-pais"
            className="text-xs text-gray-200 uppercase tracking-wider font-medium inline-flex items-center gap-1.5"
          >
            <Globe className="w-3.5 h-3.5" aria-hidden="true" />
            País
          </label>
          <select
            id="conoce-candidatos-pais"
            value={selectedCountry}
            onChange={handleCountryChange}
            className="rounded-lg border border-blue-700 bg-blue-900 px-3 py-1.5 text-xs font-medium text-white shadow-sm cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-400"
          >
            {countryOptions.map((pais) => (
              <option
                key={pais}
                value={pais}
                className="bg-white text-slate-800"
              >
                {pais}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading && (
        <section className="w-full flex items-center justify-center p-8 min-h-[480px]">
          <Loader
            size="lg"
            mensaje={`Cargando candidatos de ${selectedCountry}...`}
          />
        </section>
      )}

      {!loading && error && (
        <section className="w-full flex items-center justify-center p-8 min-h-[420px]">
          <Card className="text-center p-8 max-w-md">
            <User
              className="w-16 h-16 mx-auto text-gray-300 mb-4"
              aria-hidden="true"
            />
            <EmptyState
              title="Error al cargar candidatos"
              description={error}
              action={
                <Button
                  onClick={() => setReloadKey((prev) => prev + 1)}
                  variant="primary"
                >
                  Reintentar
                </Button>
              }
            />
          </Card>
        </section>
      )}

      {!loading && !error && candidates.length === 0 && (
        <section className="w-full flex items-center justify-center p-8 min-h-[420px]">
          <Card className="text-center p-8 max-w-md">
            <EmptyState
              icon={User}
              title={`Sin candidatos en ${selectedCountry}`}
              description={`${selectedCountry} aún no tiene candidatos aprobados para mostrar. Puedes elegir otro país en el selector.`}
            />
          </Card>
        </section>
      )}

      {!loading && !error && candidates.length > 0 && current && (
        <>
          {/* Split layout: foto | info — contenedor externo NUNCA se anima */}
          <div className="relative min-h-[800px] md:min-h-[520px] bg-blue-950 dark:bg-slate-800">
            {/* Contenido animado */}
            <div
              className={`absolute inset-0 flex flex-col md:flex-row transition-opacity duration-300 ease-out ${
                isAnimating ? "opacity-0" : "opacity-100"
              }`}
            >
              {/* ── Mitad izquierda: FOTO ── */}
              <div className="relative w-full md:w-1/2 h-[380px] md:h-auto overflow-hidden bg-blue-950 dark:bg-slate-800">
                {current.photo ? (
                  <img
                    src={current.photo}
                    alt={current.name}
                    className="absolute inset-0 w-full h-full object-cover object-center"
                    onError={(e) => {
                      e.target.style.display = "none";
                    }}
                  />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center bg-blue-950 dark:bg-slate-800">
                    <Avatar
                      nombre={current.name}
                      size="xl"
                      shape="rounded"
                      gradient="from-blue-500 to-purple-600"
                      className="w-40 h-40"
                    />
                  </div>
                )}
                {/* gradiente derecha para fusionar con el lado info */}
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-transparent to-blue-800/60 hidden md:block" />
                {/* gradiente abajo para mobile */}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-800/80 via-transparent to-transparent md:hidden" />
              </div>

              {/* ── Mitad derecha: INFO ── */}
              <div className="relative w-full md:w-1/2 bg-blue-950 dark:bg-slate-800 flex flex-col justify-center px-10 py-12 md:py-16">
                {/* Badge partido */}
                <div className="flex justify-center mb-4">
                  <span className="inline-block px-4 py-1.5 rounded-full text-xs font-semibold tracking-widest uppercase bg-blue-800 dark:bg-blue-900 text-white border border-blue-100 backdrop-blur-sm">
                    {current.party}
                  </span>
                </div>

                <h2 className="text-3xl md:text-4xl font-bold text-white leading-tight mb-1">
                  {current.name}
                </h2>
                <p className="text-gray-100 dark:text-blue-400 text-xs uppercase tracking-widest font-medium mb-5">
                  Candidato a {current.position}
                </p>

                {/* País del candidato */}
                <div className="flex items-start gap-3 mb-7">
                  <MapPin
                    className="text-blue-400 mt-0.5 shrink-0"
                    size={15}
                    aria-hidden="true"
                  />
                  <p className="text-gray-100 text-sm leading-relaxed">
                    País: {current.country}
                  </p>
                </div>

                {/* Propuestas */}
                <div className="mb-8">
                  <p className="text-gray-100 dark:text-blue-400 text-xs uppercase tracking-widest font-semibold mb-3">
                    Propuestas Principales
                  </p>
                  <ul className="space-y-2.5">
                    {current.proposals.map((p, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2.5 text-sm text-white/70"
                      >
                        <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />
                        <span className="leading-relaxed">{p}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>

          {/* Dots + contador */}
          <div className="bg-blue-950 dark:bg-slate-800 flex flex-col items-center gap-2 py-6 ">
            <div className="flex items-center gap-1.5">
              {dotStart > 0 && (
                <span className="w-1.5 h-1.5 rounded-full bg-white/20" />
              )}
              {visibleDots.map((i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => goTo(() => i)}
                  aria-label={`Ir al candidato ${i + 1}`}
                  className={`rounded-full transition-all duration-300 ${
                    i === currentIndex
                      ? "w-6 h-2 bg-white"
                      : "w-2 h-2 bg-white/25 hover:bg-white/50"
                  }`}
                />
              ))}
              {dotStart + MAX_DOTS < candidates.length && (
                <span className="w-1.5 h-1.5 rounded-full bg-white/20" />
              )}
            </div>
            <p className="text-white/25 text-xs tabular-nums">
              {currentIndex + 1} <span className="text-white/15">/</span>{" "}
              {candidates.length}
            </p>
          </div>
        </>
      )}
    </div>
  );
}

export default ConoceCandidatos;
