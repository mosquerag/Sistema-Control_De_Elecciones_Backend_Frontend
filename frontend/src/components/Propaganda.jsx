import {
  Vote,
  FileText,
  CheckCircle,
  AlertCircle,
  ShieldCheck,
} from "lucide-react";

const INFO_CARDS = [
  {
    title: "Requisitos para votar",
    imgAlt: "Documento de identidad",
    Icon: FileText,
    colorClass: "bg-blue-700",
    iconBg: "bg-blue-100",
    iconColor: "text-blue-700",
    dotColor: "bg-blue-300",
    items: [
      "Ser ciudadano registrado en el sistema.",
      "Tener tu cédula o documento de identidad vigente.",
      "Contar con una cuenta activa y aprobada.",
      "Votar dentro de las fechas habilitadas.",
    ],
    img: "https://images.unsplash.com/photo-1554224155-6726b3ff858f?w=600&q=65",
  },
  {
    title: "Proceso de votación",
    imgAlt: "Proceso de votación",
    Icon: CheckCircle,
    colorClass: "bg-emerald-700",
    iconBg: "bg-emerald-100",
    iconColor: "text-emerald-700",
    dotColor: "bg-emerald-300",
    items: [
      "Inicia sesión con tu cuenta.",
      "Revisa las elecciones activas disponibles.",
      "Selecciona tu candidato o opción preferida.",
      "Confirma tu voto de forma segura.",
    ],
    img: "https://images.unsplash.com/photo-1588681664899-f142ff2dc9b1?w=600&q=65",
  },
  {
    title: "Información importante",
    imgAlt: "Información importante",
    Icon: AlertCircle,
    colorClass: "bg-amber-700",
    iconBg: "bg-amber-100",
    iconColor: "text-amber-700",
    dotColor: "bg-amber-300",
    items: [
      "Solo puedes votar una vez por elección.",
      "Tu voto es secreto y no puede ser modificado.",
      "Verifica tu elección antes de confirmar.",
      "Consulta resultados cuando la elección finalice.",
    ],
    img: "https://images.unsplash.com/photo-1589994965851-a8f479c573a9?w=600&q=65",
  },
  {
    title: "Seguridad y confianza",
    imgAlt: "Seguridad electoral",
    Icon: ShieldCheck,
    colorClass: "bg-purple-700",
    iconBg: "bg-purple-100",
    iconColor: "text-purple-700",
    dotColor: "bg-purple-300",
    items: [
      "Tus datos se manejan de forma protegida.",
      "El sistema valida tu identidad antes de votar.",
      "Cada voto queda registrado de manera segura.",
      "La plataforma promueve transparencia y confianza.",
    ],
    img: "https://images.unsplash.com/photo-1529107386315-e1a2ed48a620?w=600&q=65",
  },
];

function Propaganda() {
  return (
    <div
      id="propaganda"
      // className="w-full flex flex-col items-center justify-center p-0 space-y-10 py-10 px-4 bg-slate-400/15 dark:bg-slate-950"
      className="w-full flex flex-col items-center justify-center p-0 space-y-20 py-10 px-4 bg-white dark:bg-blue-950/80"
    >
      {/* ── Encabezado ── */}
      <div className="text-center">
        <h2 className="text-4xl md:text-5xl font-bold mb-3 text-blue-800 dark:text-blue-100">
          {"Información Electoral"}
        </h2>
        <p className="text-lg text-gray-700 dark:text-gray-300 max-w-xl mx-auto">
          {"Conoce tus derechos y deberes como ciudadano"}
        </p>
      </div>

      {/* ── Tarjetas ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 w-full max-w-8xl ">
        {INFO_CARDS.map((card) => {
          const Icon = card.Icon;
          return (
            <div
              key={card.title}
              className={`rounded-2xl overflow-hidden group cursor-default
                bg-blue-900 border border-slate-800 dark:bg-blue-950 dark:border-slate-700
                shadow-sm hover:shadow-xl hover:-translate-y-2
                transition-all duration-500 ease-out opacity-100 translate-y-0`}
            >
              {/* Imagen cabecera */}
              <div className="relative h-44 overflow-hidden">
                <img
                  src={card.img}
                  alt={card.imgAlt}
                  className="w-full h-full object-cover brightness-75 transition-transform duration-500 group-hover:scale-105"
                />

                {/* Ícono flotante */}
                <div
                  className={`absolute bottom-3 left-4 w-11 h-11 rounded-xl flex items-center justify-center shadow-md
                    transition-transform duration-300 group-hover:scale-110 ${card.iconBg}`}
                >
                  <Icon className={`w-5 h-5 ${card.iconColor}`} />
                </div>

                {/* Badge título */}
                <div
                  className={`absolute top-3 right-3 px-3 py-0.5 rounded-full text-xs font-bold text-white ${card.colorClass}`}
                >
                  {card.title}
                </div>
              </div>

              {/* Lista */}
              <div className="p-5">
                <ul className="space-y-2.5">
                  {card.items.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2.5 text-sm text-white dark:text-gray-300"
                    >
                      <span
                        className={`mt-1.5 w-1.5 h-1.5 rounded-full flex-shrink-0 ${card.dotColor}`}
                      />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default Propaganda;
