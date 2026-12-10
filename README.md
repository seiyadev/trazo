# Trazo

Tus tableros de Excalidraw, organizados y guardados en este dispositivo. Con cuenta, también en tus otros dispositivos y para dibujar con otras personas.

- Tableros ilimitados con autoguardado, carpetas, etiquetas, favoritos, búsqueda, papelera.
- Importa y exporta `.excalidraw`, PNG y SVG; backup completo en `.zip`.
- Lápiz (Apple Pencil, S Pen): presión, modo lápiz con navegación por dedos, rechazo de palma y vista previa del trazo.
- Local primero: los datos viven en el navegador (IndexedDB) y todo funciona sin cuenta ni red.
- Cuenta opcional (GitHub y passkeys, con lista de acceso): sincronización entre dispositivos, copias semanales en el servidor, enlaces de solo lectura y salas en vivo con invitados sin cuenta. Decisiones, tablas y protocolo en [docs/backend.md](docs/backend.md).
- Funciona con [Excalidraw](https://github.com/excalidraw/excalidraw) (MIT), versión fijada `0.18.1`.

```bash
pnpm install
cp .env.example .env   # GITHUB_CLIENT_ID/SECRET y ALLOWED_GITHUB_IDS para entrar
pnpm dev        # http://localhost:8080 (Vite + API; Postgres y S3 en Docker)
pnpm stack:up   # el stack de producción en Docker, también en http://localhost:8080
pnpm test       # unit (Vitest) en todos los paquetes
pnpm e2e        # Playwright: Chromium, WebKit, iPad emulado
pnpm e2e:stack  # Playwright contra el stack (Caddy, API, socket.io, respaldo de la base)
```

Producción: un VPS con `compose.yml` (web con Caddy, API, Postgres, respaldo diario de la base) y R2 para archivos; el despliegue es el siguiente plan.

Reglas del proyecto en [AGENTS.md](AGENTS.md); diseño en [DESIGN.md](DESIGN.md).
