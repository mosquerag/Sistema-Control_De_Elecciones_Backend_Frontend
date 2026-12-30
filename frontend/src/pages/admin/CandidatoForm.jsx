import { useState, useEffect } from "react";
import Button from "@/components/common/Button";
import Label from "@/components/common/Label";
import Input from "@/components/common/Input";
import Textarea from "@/components/common/Textarea";
import Select from "@/components/common/Select";
import { getElecciones } from "@/api/elecciones";
import { getPaises } from "@/api/paises";
import { mostrarAlerta, manejarErrorApi, toastExito } from "@/utils/alertas";
import ImageUpload from "@/components/common/ImageUpload";
import { Country } from "country-state-city";
import { AlertCircle } from "lucide-react";

const normalizarTexto = (valor) =>
  String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

const sortCountries = (list) => {
  const arr = [...list];
  arr.sort((a, b) => {
    if (a.isoCode === "CO") return -1;
    if (b.isoCode === "CO") return 1;
    return String(a.name || "").localeCompare(String(b.name || ""));
  });
  return arr;
};

export default function CandidatoForm({ candidato, onSubmit, onCancel }) {
  const [paises, setPaises] = useState(() => sortCountries(Country.getAllCountries()).map((c) => ({ name: c.name, isoCode: c.isoCode })));
  const [elecciones, setElecciones] = useState([]);
  const [loadingElecciones, setLoadingEl] = useState(true);
  const [previewImage, setPreviewImage] = useState(candidato?.fotoPerfil || null);

  const [formData, setFormData] = useState({
    cedula: candidato?.cedula || "",
    nombre: candidato?.nombre || "",
    partido: candidato?.partido || "",
    propuestas: candidato?.propuestas || "",
    idEleccion: candidato?.idEleccion?._id || candidato?.idEleccion || "",
    fotoPerfil: candidato?.fotoPerfil || "",
    pais: candidato?.pais || "Colombia",
    idPais: candidato?.idPais?._id || candidato?.idPais || "",
    password: "",
  });

  useEffect(() => {
    getPaises()
      .then((r) => {
        const data = r.data?.data || r.data || [];
        if (Array.isArray(data) && data.length > 0) {
          const mapped = data
            .map((p) => ({
              name: p.nombre,
              isoCode: String(p.codigo || "").toUpperCase(),
              _id: p._id,
            }))
            .filter((p) => p.name && p.isoCode);
          setPaises(sortCountries(mapped));
          const co = mapped.find((p) => p.isoCode === "CO" || p.name === "Colombia");
          setFormData((prev) => {
            if (prev.pais) return prev;
            return { ...prev, pais: co?.name || "Colombia", idPais: co?._id || "" };
          });
        }
      })
      .catch(() => {
        // fallback local ya cargado
      });
  }, []);

  useEffect(() => {
    let activo = true;
    getElecciones({
      pais: formData.pais,
      ...(formData.idPais ? { idPais: formData.idPais } : {}),
    })
      .then((r) => {
        const data = r.data?.data || r.data || [];
        if (activo) setElecciones(Array.isArray(data) ? data : []);
      })
      .catch((err) => manejarErrorApi(err, "Error al cargar las elecciones"))
      .finally(() => {
        if (activo) setLoadingEl(false);
      });
    return () => {
      activo = false;
    };
  }, [formData.pais, formData.idPais]);

  const eleccionesFiltradas = elecciones.filter((e) => {
    const idPaisActual = String(formData.idPais || "");
    if (!formData.pais && !idPaisActual) return true;
    const paisesEleccion = [e.pais, e.paisPrincipal].map(normalizarTexto);
    const coincideNombre =
      Boolean(formData.pais) && paisesEleccion.includes(normalizarTexto(formData.pais));
    const idPaisEleccion = String(e.idPais?._id || e.idPais || "");
    const coincideId = Boolean(
      idPaisActual && idPaisEleccion && idPaisEleccion === idPaisActual,
    );
    return coincideNombre || coincideId;
  });

  // Al editar, conservar preseleccionada la elección actual del candidato
  // aunque tenga otro estado, siempre que pertenezca al mismo país.
  const eleccionActual = candidato?.idEleccion;
  const idEleccionActual = eleccionActual?._id || eleccionActual || "";
  const opcionesElecciones =
    idEleccionActual &&
    !eleccionesFiltradas.some((e) => String(e._id) === String(idEleccionActual)) &&
    (!eleccionActual?.pais ||
      normalizarTexto(eleccionActual.pais) === normalizarTexto(formData.pais))
      ? [
          ...eleccionesFiltradas,
          {
            _id: idEleccionActual,
            titulo: eleccionActual?.titulo || "Elección actual",
          },
        ]
      : eleccionesFiltradas;

  const handleChange = (e) => {
    const { name, value, type, files } = e.target;

    if (type === "file") {
      const file = files[0];
      if (!file) return;

      const validTypes = ["image/jpeg", "image/jpg", "image/png", "image/gif", "image/webp"];
      if (!validTypes.includes(file.type)) {
        mostrarAlerta("warning", "Formato inválido", "Solo se permiten imágenes JPG, PNG, GIF o WEBP");
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        mostrarAlerta("warning", "Imagen muy grande", "La imagen no debe superar 5MB");
        return;
      }

      const reader = new FileReader();
      reader.onloadend = () => {
        setFormData((prev) => ({ ...prev, [name]: reader.result }));
        setPreviewImage(reader.result);
        toastExito("Imagen cargada correctamente");
      };
      reader.onerror = () => mostrarAlerta("error", "Error al cargar imagen", "Intenta con otra imagen");
      reader.readAsDataURL(file);
      return;
    }

    if (name === "pais") {
      const selected = paises.find((p) => p.name === value);
      setLoadingEl(true);
      setFormData((prev) => ({
        ...prev,
        pais: value,
        idPais: selected?._id || "",
        idEleccion: "", // al cambiar país, limpiar elección
      }));
      return;
    }

    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    if (!formData.cedula || !formData.nombre || !formData.partido || !formData.propuestas || !formData.idEleccion || !formData.pais) {
      mostrarAlerta("warning", "Advertencia", "Completa todos los campos obligatorios");
      return;
    }
    if (!/^\d{11}$/.test(formData.cedula)) {
      mostrarAlerta("warning", "Campo inválido", "La cédula debe tener exactamente 11 dígitos numéricos");
      return;
    }
    if (!candidato && (!formData.password || formData.password.length < 8)) {
      mostrarAlerta("warning", "Campo inválido", "La contraseña debe tener al menos 6 caracteres");
      return;
    }
    if (!formData.fotoPerfil) {
      mostrarAlerta("warning", "Foto requerida", "Debes seleccionar una foto de perfil");
      return;
    }

    onSubmit({
      ...formData,
      cedula: String(formData.cedula).replace(/\D/g, ""),
      idPais: formData.idPais || null,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <Label htmlFor="nombre">
            {"Nombre"} <span className="text-red-500">*</span>
          </Label>
          <Input id="nombre" name="nombre" value={formData.nombre} onChange={handleChange} required placeholder="Ej: Juan Pérez" />
        </div>
        <div>
          <Label htmlFor="cedula">
            {"Cédula"} <span className="text-red-500">*</span>
          </Label>
          <Input id="cedula" name="cedula" value={formData.cedula} onChange={handleChange} required placeholder="11 dígitos" maxLength={11} />
        </div>
        <div>
          <Label htmlFor="pais">
            {"País"} <span className="text-red-500">*</span>
          </Label>
          <Select
            id="pais"
            name="pais"
            value={formData.pais}
            onChange={handleChange}
            required
            options={[
              { value: "", label: "-- Seleccione un país --" },
              ...paises.map((pais) => ({ value: pais.name, label: pais.name })),
            ]}
          />
        </div>
        {!candidato && (
          <div>
            <Label htmlFor="password">
              {"Contraseña"} <span className="text-red-500">*</span>
            </Label>
            <Input id="password" name="password" type="password" value={formData.password} onChange={handleChange} required placeholder="Mínimo 8 caracteres" />
          </div>
        )}
        <div>
          <Label htmlFor="partido">
            {"Partido Político"} <span className="text-red-500">*</span>
          </Label>
          <Input id="partido" name="partido" value={formData.partido} onChange={handleChange} required placeholder="Ej: Partido Democrático" />
        </div>
        <div>
          <Label htmlFor="idEleccion">
            {"Elección"} <span className="text-red-500">*</span>
          </Label>
          {loadingElecciones ? (
            <p className="text-sm text-gray-500 py-2.5">Cargando elecciones...</p>
          ) : (
            <>
              <Select
                id="idEleccion"
                name="idEleccion"
                value={formData.idEleccion}
                onChange={handleChange}
                required
                options={[
                  { value: "", label: "-- Seleccione una elección --" },
                  ...opcionesElecciones.map((e) => ({ value: e._id, label: e.titulo })),
                ]}
              />
              {opcionesElecciones.length === 0 && (
                <p className="text-xs text-amber-600 mt-1">
                  <AlertCircle className="w-4 h-4 inline mr-1" aria-hidden="true" />
                  No hay elecciones registradas para el país seleccionado.
                </p>
              )}
            </>
          )}
        </div>
        <div className={candidato ? "" : "md:col-span-2"}>
          <Label htmlFor="propuestas">
            Propuestas <span className="text-red-500">*</span>
          </Label>
          <Textarea id="propuestas" name="propuestas" value={formData.propuestas} onChange={handleChange} rows={4} required placeholder="Escribe las propuestas del candidato aquí..." />
        </div>
      </div>

      <div className="grid grid-cols-1">
        <div>
          <ImageUpload
            name="fotoPerfil"
            value={previewImage}
            onChange={(e) => handleChange(e)}
            required
            label="Foto de Perfil"
            onError={(msg) => mostrarAlerta("warning", "Imagen inválida", msg)}
          />
        </div>
      </div>

      <div className="flex gap-3 pt-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" variant="primary">
          {candidato ? "Guardar cambios" : "Crear candidato"}
        </Button>
      </div>
    </form>
  );
}
