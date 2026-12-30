import { Sun, Moon } from "lucide-react";
import { useTheme } from "@/hooks/useTheme";

export default function ThemeToggle({ variant = 'pill' }) {
  const { isDark, toggleTheme } = useTheme();
  const ariaLabel = isDark
    ? "Cambiar a modo claro"
    : "Cambiar a modo oscuro";
  const title = isDark ? "Modo claro" : "Modo oscuro";

  if (variant === 'icon') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        className="p-2 rounded-lg transition-colors duration-200 hover:bg-blue-500/50 dark:hover:bg-blue-800/50"
        aria-label={ariaLabel}
        title={title}
      >
        {isDark
          ? <Sun  className="w-5 h-5 md:w-6 md:h-6 text-yellow-400" aria-hidden="true" />
          : <Moon className="w-5 h-5 md:w-6 md:h-6 text-slate-600" aria-hidden="true" />
        }
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-blue-600 transition-all duration-300 shadow-md"
      aria-label={ariaLabel}
      title={title}
    >
      {isDark
        ? <Sun  className="w-5 h-5 text-yellow-400" aria-hidden="true" />
        : <Moon className="w-5 h-5 text-slate-900" aria-hidden="true" />
      }
    </button>
  );
}
