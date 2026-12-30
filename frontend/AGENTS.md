# Reglas del frontend — VoteSecure

React 19 + Vite 7 + Tailwind 3 + React Router 7 + Axios + `i18next`/`react-i18next` + `lucide-react` + `react-toastify`.

## Arquitectura y responsabilidades

- `src/api/`: `axios.js` (baseURL desde `VITE_API_URL`, `withCredentials`, refresh único) y módulos por dominio (`auth.js`, etc.). Componentes no hacen `fetch`/`axios` directos.
- `src/context/`: `AuthContext.jsx`, `ThemeContext.jsx`, `CountdownContext.jsx`. El logout debe invocar `/api/auth/logout` en backend, no solo limpiar estado local.
- `src/components/common/`: primer lugar donde buscar Botón, Input, Select, Modal, Table, EmptyState, Header, Sidebar, etc. Antes de crear un componente nuevo, comprobar si ya existe uno equivalente.
- `src/layouts/` y `src/pages/<rol>/`: layouts por rol (`admin`, `candidato`, `ciudadano`, `auth`, `perfil`); las rutas declaradas en `src/router/AppRouter.jsx` deben coincidir con `src/utils/constants.js` (`ROUTES`) y recibir las props que esperan.
- `index.html`: favicon `vote-icon.svg` debe existir en `public/`.

## UI, i18n y accesibilidad

- Cargar `react-ui-accessibility` antes de modificar vistas, estilos o traducciones.
- Paleta exacta de `src/index.css` (no introducir otros colores de marca); `Inter` para cuerpo y `Poppins` para encabezados.
- Iconografía con `lucide-react`; sin emojis sueltos como iconos de interfaz.
- i18n: claves jerárquicas, `localStorage` + idioma del navegador, selector compacto junto a `ThemeToggle` en Header público y layouts con menú móvil.
- Formularios, tablas, modales, estados vacíos y alertas unificados; accesibilidad WCAG AA (etiquetas, foco, contraste, `aria-*`, teclado, responsive).
- Cero `eslint` errors/warnings; sin imports ni variables sin usar; sin variables declaradas después de usarse (`no-use-before-define`).

## Verificación

```bash
cd frontend
npm run lint     # meta: 0 errores, 0 warnings
npm run build    # sin fallos
```
