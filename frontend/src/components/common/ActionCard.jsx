import { Link } from "react-router-dom";

const ActionCard = ({
  title        = "",
  description  = "",
  icon         = null,
  route        = null,
  onClick      = null,
  actionLabel  = "Acceder",
  className    = "",
}) => {
  const content = (
    <>
      {/* Contenido */}
      <div className="relative z-10">
        {/* Ícono */}
        <div
          className={`inline-flex p-2.5 rounded-lg
            bg-blue-500 dark:bg-blue-400 text-white dark:text-gray-900
            mb-3`}
        >
          {icon}
        </div>

        {/* Título */}
        <h3 className="text-base md:text-lg font-semibold text-slate-800 dark:text-white mb-1.5">
          {title}
        </h3>

        {/* Descripción */}
        <p className="text-slate-600 dark:text-slate-400 text-xs md:text-sm">
          {description}
        </p>

        {/* Enlace inferior */}
        <div
          className="mt-3 md:mt-4 flex items-center
            text-blue-600 dark:text-blue-500 font-medium text-sm
            group-hover:translate-x-2 transition-transform duration-300"
        >
          {actionLabel}
          <svg
            className="w-4 h-4 ml-2"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 5l7 7-7 7"
            />
          </svg>
        </div>
      </div>
    </>
  );

  const baseClasses = `
  group bg-white dark:bg-gray-800
  border border-blue-500 dark:border-blue-400
  rounded-xl p-5
  shadow-sm hover:shadow-md
  transition-all duration-200
  cursor-pointer relative overflow-hidden
  ${className}
`;

  // Si tiene ruta → usar Link
  if (route) {
    return (
      <Link to={route} className={`block ${baseClasses}`}>
        {content}
      </Link>
    );
  }

  // Si tiene onClick → usar div
  return (
    <div onClick={onClick} className={baseClasses}>
      {content}
    </div>
  );
};

export default ActionCard;