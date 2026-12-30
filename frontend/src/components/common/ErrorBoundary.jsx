import React from "react";

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    if (import.meta.env.DEV) {
      console.error("Error capturado por ErrorBoundary:", error);
    }
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <main
          role="alert"
          className="min-h-screen flex items-center justify-center bg-slate-50 px-4"
        >
          <section className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-lg">
            <h1 className="text-xl font-bold text-slate-900">
              Ocurrió un problema inesperado
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              La pantalla no pudo mostrarse. Puedes recargar para continuar.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-5 rounded-xl bg-blue-700 px-5 py-2 font-semibold text-white"
            >
              Recargar
            </button>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
