const EmptyState = ({
  icon: Icon    = null,
  title         = null,
  description   = null,
  action        = null,
  className     = "",
  iconColor     = "text-gray-300",
}) => {
  const titleText = title || "No hay datos";
  return (
    <div className={`text-center py-12 px-4 ${className}`}>
      {/* Ícono */}
      {Icon && (
        <Icon className={`w-16 h-16 mx-auto mb-4 ${iconColor}`} />
      )}

      {/* Título */}
      <p className="text-blue-600 dark:text-blue-300 text-lg font-semibold mb-1">
        {titleText}
      </p>

      {/* Descripción */}
      {description && (
        <p className="text-blue-400 dark:text-blue-500 text-sm mt-1 mb-4">
          {description}
        </p>
      )}

      {/* Acción */}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
};

export default EmptyState;