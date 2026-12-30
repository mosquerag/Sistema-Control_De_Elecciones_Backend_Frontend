import { useState, useEffect } from "react";
import Button from "@/components/common/Button";
import Card from "@/components/common/Card";
import Label from "@/components/common/Label";
import Input from "@/components/common/Input";
import Textarea from "@/components/common/Textarea";
import Select from "@/components/common/Select";
import { getTiposEleccion } from "@/api/tiposElecciones";
import { getPaises } from "@/api/paises";
import { mostrarAlerta, manejarErrorApi } from "@/utils/alertas";
import { AlertCircle } from "lucide-react";
import { Country } from "country-state-city";
import { useAuth } from "@/hooks/useAuth";

const sortCountries = (list) =>
  [...list].sort((a, b) => {
    if (a.isoCode === "CO") return -1;
    if (b.isoCode === "CO") return 1;
    return String(a.name || "").localeCompare(String(b.name || ""), "es");
  });

export default function EleccionForm({ eleccion, onSubmit, onCancel }) {
  const { user } = useAuth();
  const esAdminGlobal = user?.rol === "admin" && user?.esAdminFijo === true && !user?.pais;
  const paisAdmin = esAdminGlobal ? "" : (user?.pais || "");
  const [tiposEleccion, setTiposEleccion] = useState([]);
  const [paises, setPaises] = useState(() =>
    sortCountries(Country.getAllCountries()).map((p) => ({ name: p.name, isoCode: p.isoCode })),
  );

  // Leer fecha UTC correctamente para el input sin desfase de día
  const normalizarFechaParaInput = (fechaString) => {
    if (!fechaString) return "";
    try {
      const fecha = new Date(fechaString);
      const year = fecha.getUTCFullYear();
      const month = String(fecha.getUTCMonth() + 1).padStart(2, "0");
      const day = String(fecha.getUTCDate()).padStart(2, "0");
      return `${year}-${month}-${day}`;
    } catch {
      return "";
    }
  };

  const [formData, setFormData] = useState({
    titulo: eleccion?.titulo || "",
    descripcion: eleccion?.descripcion || "",
    idTipoEleccion: eleccion?.idTipoEleccion?._id || "",
    fechaInicio: normalizarFechaParaInput(eleccion?.fechaInicio),
    fechaFin: normalizarFechaParaInput(eleccion?.fechaFin),
    activa: eleccion?.activa ?? true,
    alcance: eleccion?.alcance || "nacional",
    pais: eleccion?.pais || paisAdmin || "Colombia",
    idPais: eleccion?.idPais?._id || eleccion?.idPais || "",
    paisPrincipal: eleccion?.paisPrincipal || eleccion?.pais || paisAdmin || "Colombia",
    paisesElegibles: eleccion?.paisesElegibles || [],
    zonaHoraria: eleccion?.zonaHoraria || "UTC",
  });

  useEffect(() => {
    let activo = true;
    getTiposEleccion()
      .then((res) => {
        if (!activo) return;
        const data = res.data?.data || res.data || [];
        setTiposEleccion(Array.isArray(data) ? data : []);
      })
      .catch((error) => {
        if (activo) manejarErrorApi(error, "Error al cargar tipos de elección");
      });
    return () => {
      activo = false;
    };
  }, []);

  useEffect(() => {
    getPaises()
      .then((res) => {
        const data = res.data?.data || res.data || [];
        if (Array.isArray(data) && data.length > 0) {
          const mapped = sortCountries(
            data
              .map((p) => ({
                name: p.nombre,
                isoCode: String(p.codigo || "").toUpperCase(),
                _id: p._id,
              }))
              .filter((p) => p.name),
          );
          setPaises(mapped);
          const co = mapped.find((p) => p.isoCode === "CO" || p.name === "Colombia");
          setFormData((prev) => {
            if (!paisAdmin && !prev.pais) {
              return { ...prev, pais: co?.name || "Colombia", idPais: co?._id || "" };
            }
            const selected = mapped.find((p) => p.name === (paisAdmin || prev.pais));
            return {
              ...prev,
              pais: paisAdmin || prev.pais,
              idPais: selected?._id || prev.idPais || "",
              paisPrincipal: paisAdmin || prev.paisPrincipal || prev.pais,
            };
          });
        }
      })
      .catch(() => {
        // mantener lista local como respaldo
      });
  }, [paisAdmin]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    if (name === "pais") {
      const selected = paises.find((p) => p.name === value);
      setFormData((prev) => ({
        ...prev,
        pais: value,
        idPais: selected?._id || "",
        paisPrincipal: prev.alcance === "nacional" ? value : prev.paisPrincipal,
      }));
      return;
    }
    setFormData({
      ...formData,
      [name]: type === "checkbox" ? checked : value,
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    // Validaciones
    if (
      !formData.titulo ||
      !formData.idTipoEleccion ||
      !formData.fechaInicio ||
      !formData.fechaFin
    ) {
      mostrarAlerta(
        "warning",
        "Advertencia",
        "Completa todos los campos obligatorios",
      );
      return;
    }

    if (formData.fechaFin < formData.fechaInicio) {
      mostrarAlerta(
        "error",
        "Ocurrió un error",
        "La fecha de fin debe ser posterior a la fecha de inicio",
      );
      return;
    }
    if (formData.alcance === "nacional" && !formData.paisPrincipal) {
      mostrarAlerta(
        "warning",
        "País Principal",
        "Selecciona el país principal",
      );
      return;
    }
    if (
      formData.alcance === "internacional" &&
      formData.paisesElegibles.length === 0
    ) {
      mostrarAlerta(
        "warning",
        "Países elegibles",
        "Selecciona al menos un país elegible",
      );
      return;
    }

    const dataToSend = {
      ...formData,
      pais: paisAdmin || formData.pais,
      paisPrincipal: formData.alcance === "nacional" ? (paisAdmin || formData.pais) : formData.paisPrincipal,
      idPais: formData.idPais || null,
      fechaInicio: formData.fechaInicio, // "2026-05-06" → backend: 2026-05-06T00:00:00.000Z
      fechaFin: formData.fechaFin, // "2026-05-06" → backend: 2026-05-06T23:59:59.999Z
    };

    onSubmit(dataToSend);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* País propietario */}
      <div>
        <Label htmlFor="pais">{"País Principal"} <span className="text-red-500">*</span></Label>
        <Select
          id="pais"
          name="pais"
          value={paisAdmin || formData.pais}
          onChange={handleChange}
          disabled={Boolean(paisAdmin)}
          required
          options={[
            { value: "", label: "-- Seleccione un país --" },
            ...paises.map((pais) => ({ value: pais.name, label: pais.name })),
          ]}
        />
      </div>

      {/* Título y Tipo */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <Label htmlFor="titulo">
            {"Título de la Elección"} <span className="text-red-500">*</span>
          </Label>
          <Input
            type="text"
            id="titulo"
            name="titulo"
            value={formData.titulo}
            onChange={handleChange}
            required
            placeholder="Ej: Elecciones Presidenciales 2026"
          />
        </div>
        <div>
          <Label htmlFor="idTipoEleccion">
            {"Tipo de Elección"} <span className="text-red-500">*</span>
          </Label>
          <Select
            id="idTipoEleccion"
            value={formData.idTipoEleccion}
            onChange={(e) => {
              setFormData({
                ...formData,
                idTipoEleccion: e.target.value,
              });
            }}
            options={[
              { value: "", label: "-- Selecciona un tipo --" },
              ...tiposEleccion
                .filter((tipo) => tipo.activa === true)
                .filter((tipo) => !tipo.pais || String(tipo.pais).trim().toLowerCase() === String(paisAdmin || formData.pais).trim().toLowerCase())
                .map((tipo) => ({
                  value: tipo._id,
                  label: tipo.nombre,
                })),
            ]}
          />
          {tiposEleccion.length === 0 && (
            <p className="text-sm text-red-500 mt-1">
              <AlertCircle className="w-4 h-4 inline mr-1" aria-hidden="true" />
              Primero debes crear un tipo de elección
            </p>
          )}
        </div>
      </div>

      {/* Descripción */}
      <div>
        <Label htmlFor="descripcion">{"Descripción"}</Label>
        <Textarea
          id="descripcion"
          name="descripcion"
          value={formData.descripcion}
          onChange={handleChange}
          rows={4}
          placeholder="Describe los detalles de esta elección..."
        />
      </div>

      {/* Fechas */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <Label htmlFor="fechaInicio">
            {"Fecha de Inicio"} <span className="text-red-500">*</span>
          </Label>
          <Input
            type="date"
            id="fechaInicio"
            name="fechaInicio"
            value={formData.fechaInicio}
            onChange={handleChange}
            required
          />
        </div>

        <div>
          <Label htmlFor="fechaFin">
            {"Fecha de Fin"} <span className="text-red-500">*</span>
          </Label>
          <Input
            type="date"
            id="fechaFin"
            name="fechaFin"
            value={formData.fechaFin}
            onChange={handleChange}
            required
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <Label htmlFor="alcance">{"Alcance"}</Label>
          <Select
            id="alcance"
            name="alcance"
            value={formData.alcance}
            onChange={handleChange}
            options={[
              { value: "nacional", label: "Nacional" },
              { value: "internacional", label: "Internacional" },
              { value: "global", label: "Global" },
            ]}
          />
        </div>
        <div>
          <Label htmlFor="zonaHoraria">{"Zona Horaria"}</Label>
          <Input
            id="zonaHoraria"
            name="zonaHoraria"
            value={formData.zonaHoraria}
            onChange={handleChange}
            placeholder="UTC"
          />
        </div>
      </div>

      {formData.alcance === "nacional" && (
        <div>
          <Label htmlFor="paisPrincipal">{"País Principal"}</Label>
          <Select
            id="paisPrincipal"
            name="paisPrincipal"
            value={formData.paisPrincipal}
            onChange={handleChange}
            options={[
              { value: "", label: "-- Seleccione un país --" },
              ...paises.map((pais) => ({ value: pais.name, label: pais.name })),
            ]}
          />
        </div>
      )}

      {formData.alcance === "internacional" && (
        <fieldset className="border border-slate-200 dark:border-slate-700 rounded-xl p-4">
          <legend className="px-2 text-sm font-medium text-slate-700 dark:text-slate-300">
            {"Países elegibles"}
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto">
            {paises.map((pais) => (
              <label
                key={pais.isoCode}
                className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300"
              >
                <input
                  type="checkbox"
                  checked={formData.paisesElegibles.includes(pais.name)}
                  onChange={(event) => {
                    setFormData((prev) => ({
                      ...prev,
                      paisesElegibles: event.target.checked
                        ? [...prev.paisesElegibles, pais.name]
                        : prev.paisesElegibles.filter((name) => name !== pais.name),
                    }));
                  }}
                  className="w-4 h-4 text-blue-600 border-slate-300 rounded"
                />
                {pais.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {/* Estado Activo */}
      <div className="flex items-center">
        <input
          type="checkbox"
          name="activa"
          id="activa"
          checked={formData.activa}
          onChange={handleChange}
          className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
        />
        <label
          htmlFor="activa"
          className="ml-2 text-sm font-medium text-gray-700 dark:text-gray-100"
        >
          {"Elección activa (los ciudadanos pueden votar)"}
        </label>
      </div>

      {/* Nota */}
      <Card className="bg-blue-50 border border-blue-200 p-4">
        <p className="text-sm text-blue-800 dark:text-blue-300">
          <strong>Nota:</strong> Una elección activa estará disponible para que
          los ciudadanos voten. Solo puede haber una elección activa a la vez.
        </p>
      </Card>

      {/* Botones */}
      <div className="flex gap-3 justify-end pt-4 border-t">
        <Button type="button" variant="secondary" onClick={onCancel}>
          {"Cancelar"}
        </Button>
        <Button
          type="submit"
          variant="primary"
          className="bg-green-600 hover:bg-green-700 text-white px-4 py-2"
        >
          {eleccion ? "Editar" : "Nuevo"} {"Elecciones"}
        </Button>
      </div>
    </form>
  );
}
