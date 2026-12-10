# Trazo

Tus tableros de Excalidraw, organizados y guardados en este dispositivo.

- Tableros ilimitados con autoguardado, carpetas, etiquetas, favoritos, búsqueda, papelera.
- Importa y exporta `.excalidraw`, PNG y SVG; backup completo en `.zip`.
- Lápiz (Apple Pencil, S Pen): presión, modo lápiz con navegación por dedos, rechazo de palma y vista previa del trazo.
- Los datos viven en el navegador (IndexedDB). Se está construyendo un backend opcional (cuenta, sincronización, enlaces y salas): plan en [docs/backend.md](docs/backend.md).
- Funciona con [Excalidraw](https://github.com/excalidraw/excalidraw) (MIT), versión fijada `0.18.1`.

```bash
pnpm install
cp .env.example .env && cp apps/api/.env.example apps/api/.env
pnpm dev        # http://localhost:8080 (Vite + API; Postgres y S3 en Docker)
pnpm stack:up   # el stack de producción en Docker, también en http://localhost:8080
pnpm test       # unit (Vitest) en todos los paquetes
pnpm e2e        # Playwright: Chromium, WebKit, iPad emulado
```

Reglas del proyecto en [AGENTS.md](AGENTS.md); diseño en [DESIGN.md](DESIGN.md).
