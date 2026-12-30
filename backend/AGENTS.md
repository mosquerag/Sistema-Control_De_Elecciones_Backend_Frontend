# Reglas del backend — VoteSecure

Express 4 (ESM) + Mongoose 8 + MongoDB (`backend/utils/db.js`, variable `MONGO`) + Passport Google OAuth 2.0 + JWT + `express-session`/`connect-mongo`.

## Arquitectura y responsabilidades

- `index.js`: bootstrap, `helmet`, `cors`, `cookie-parser`, sesión, Passport, `trust proxy`, montaje de rutas y arranque del servidor. Sin lógica de negocio ni contraseñas hardcodeadas.
- `config/`: configuración externa (Google OAuth, DB, correo). Debe fallar de forma controlada si faltan credenciales, nunca con `OAuth2Strategy requires a clientID option` no capturado.
- `routes/`: definición de rutas, middlewares, validación `express-validator` y límites de tasa (`middlewares/rateLimits.js`). Ninguna ruta de auth duplicada que omita limitadores.
- `controllers/`: lógica de negocio. `authController.js` es el punto único para login/registro/OAuth; removal de controladores legacy sin imports solo tras verificar con `grep`.
- `middlewares/`: `verifyToken.js`, `roleMiddleware.js`, `sanitize.js`, `rateLimits.js`, `validate...`. Reutilizar, no reimplementar.
- `models/`: esquemas Mongoose (`Usuario.js` con `rol`, `esGoogleAuth`, `perfilPendiente`, `esAdminFijo`, índices sparse y borrado lógico). Cambiar un esquema implica revisar todos sus consumidores y `docs/BASE_DE_DATOS.md`.

## Seguridad y contrato API

- Cargar `owasp-security` y `error-validation` antes de cambiar auth, rutas o validaciones.
- Roles: `admin`, `candidato`, `ciudadano`. El rol **nunca** proviene de `req.query.state` ni del body del registro público; promover a admin exige aprobación de un admin autenticado.
- OAuth: `state` aleatorio con verificación CSRF; `googleCallback` y `googleRegister` reales; perfil incompleto → flujo pendiente, no cuenta admin activa.
- Cookies: `httpOnly`, `secure` en producción, `sameSite` acorde al despliegue; `app.set("trust proxy", 1)` tras proxy inverso; CORS con `credentials: true` y origen de lista blanca.
- Nunca devolver `resetToken`, contraseñas temporales, hashes ni stack traces.
- `verifyToken` valida firma **y** estado activo/no eliminado del usuario.
- Respuestas consistentes con códigos HTTP semánticos (400/401/403/404/409/429/500).

## Verificación

```bash
cd backend
npm test                              # Vitest
node --check index.js                 # y cada archivo modificado
node -e "import('./config/googleOAuth.js').catch(e => console.error('OK controlado:', e.message))"
```
