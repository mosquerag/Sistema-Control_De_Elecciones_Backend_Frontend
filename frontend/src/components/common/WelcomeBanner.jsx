const WelcomeBanner = ({
  nombre,
  subtitle,
}) => {
  const name = nombre || "Usuario";
  return (
    <div className="text-left mb-6">
      <h1 className="text-2xl md:text-3xl font-semibold text-blue-600 dark:text-blue-400 mb-1.5">
        {`Bienvenido, ${name}`}
      </h1>
      <p className="text-sm md:text-base !text-slate-600 dark:!text-slate-300">
        {subtitle || "Tu voz importa. ¡Ejerce tu derecho al voto!"}
      </p>
    </div>
  );
};

export default WelcomeBanner;
