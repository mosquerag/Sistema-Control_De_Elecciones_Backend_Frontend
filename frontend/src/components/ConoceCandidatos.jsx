import { useState, useEffect } from "react";
import Button from "./common/Button";
import Card from "./common/Card";
import Loader from "./common/Loader";
import EmptyState from "./common/EmptyState";
import Avatar from "./common/Avatar";
import { User, MapPin } from "lucide-react";
import { getPublicCandidatos } from "@/api/candidatos";
import { useAuth } from "@/hooks/useAuth";
import {
  countriesMatch,
  detectCountryLocally,
  detectVisitorCountry,
  getBrowserTimeZone,
  resolveCountryInfo,
} from "@/utils/countryDetector";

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

function ConoceCandidatos() {
  const { user } = useAuth();
  const [detectedCountry, setDetectedCountry] = useState(() => {
    const stored = user?.pais?.trim() || getStoredUserCountry();
    if (stored) {
      const info = resolveCountryInfo(stored);
      return info?.nameEs || stored;
    }
    return detectCountryLocally().country;
  });
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Detectar automáticamente el país del visitante (cualquier país del mundo)
  useEffect(() => {
    let cancelled = false;

    const cargarCandidatos = async () => {
      setCandidates([]);
      setCurrentIndex(0);
      setIsAnimating(false);
      setError(null);
      setLoading(true);

      try {
        const userCountry =
          (typeof user?.pais === "string" && user.pais.trim()) ||
          getStoredUserCountry() ||
          null;

        const targetCountry = userCountry
          ? resolveCountryInfo(userCountry)?.nameEs || userCountry
          : (await detectVisitorCountry()).country;

        if (cancelled) return;
        setDetectedCountry(targetCountry);

        const tz = getBrowserTimeZone();
        const response = await getPublicCandidatos(targetCountry, tz);
        if (cancelled) return;

        const payload = response.data || {};
        const finalCountry = payload.paisAplicado || targetCountry;
        setDetectedCountry(finalCountry);

        const lista = Array.isArray(payload.data) ? payload.data : [];

        // Garantiza coincidencia exacta por país/ISO (soporta español e inglés)
        const formateados = lista
          .filter((c) => countriesMatch(c.pais || finalCountry, finalCountry))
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
              country: resolveCountryInfo(c.pais || finalCountry)?.nameEs || c.pais || finalCountry,
              photo: c.fotoPerfil || null,
              proposals:
                propuestas.length > 0
                  ? propuestas
                  : ["Sin propuestas registradas"],
            };
          });

        setCandidates(formateados);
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
  }, [user?.pais, reloadKey]);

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

  const goTo = (fn) => {
    setIsAnimating(true);
    setTimeout(() => {
      setCurrentIndex(fn);
      setIsAnimating(false);
    }, 300);
  };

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
      {/* Header limpio sin selector manual — país detectado automáticamente */}
      <div className="bg-gradient-to-br bg-blue-950 dark:bg-slate-800 text-center py-10 px-4">
        <h1 className="text-4xl md:text-5xl font-bold text-white tracking-tight mb-2">
          Conoce a los Candidatos
        </h1>
        <p className="text-gray-100 dark:text-blue-400 text-sm uppercase tracking-widest font-medium">
          {loading
            ? `Detectando candidatos en ${detectedCountry}...`
            : `${candidates.length} ${
                candidates.length === 1
                  ? "candidato registrado"
                  : "candidatos registrados"
              } en ${detectedCountry}`}
        </p>
        <div className="mt-3 inline-flex items-center gap-1.5 text-xs text-blue-200/90">
          <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Ubicación detectada: {detectedCountry}</span>
        </div>
      </div>

      {loading && (
        <section className="w-full flex items-center justify-center p-8 min-h-[480px]">
          <Loader
            size="lg"
            mensaje={`Cargando candidatos de ${detectedCountry}...`}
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
              title={`Sin candidatos en ${detectedCountry}`}
              description={`Aún no hay candidatos aprobados registrados para ${detectedCountry}.`}
            />
          </Card>
        </section>
      )}

      {!loading && !error && candidates.length > 0 && current && (
        <>
          <div className="relative min-h-[800px] md:min-h-[520px] bg-blue-950 dark:bg-slate-800">
            <div
              className={`absolute inset-0 flex flex-col md:flex-row transition-opacity duration-300 ease-out ${
                isAnimating ? "opacity-0" : "opacity-100"
              }`}
            >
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
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-transparent to-blue-800/60 hidden md:block" />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-800/80 via-transparent to-transparent md:hidden" />
              </div>

              <div className="relative w-full md:w-1/2 bg-blue-950 dark:bg-slate-800 flex flex-col justify-center px-10 py-12 md:py-16">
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

          <div className="bg-blue-950 dark:bg-slate-800 flex flex-col items-center gap-2 py-6">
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
