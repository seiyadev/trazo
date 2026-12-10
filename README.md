# Trazo

Tus tableros de Excalidraw, organizados y guardados en este dispositivo.

- Tableros ilimitados con autoguardado, carpetas, etiquetas, favoritos, búsqueda, papelera.
- Importa y exporta `.excalidraw`, PNG y SVG; backup completo en `.zip`.
- Lápiz (Apple Pencil, S Pen): presión, modo lápiz con navegación por dedos, rechazo de palma y vista previa del trazo.
- Los datos viven en el navegador (IndexedDB). Vercel solo sirve los archivos de la app.
- Funciona con [Excalidraw](https://github.com/excalidraw/excalidraw) (MIT), versión fijada `0.18.1`.

```bash
pnpm install
pnpm dev        # http://localhost:5173
pnpm test       # unit (Vitest)
pnpm e2e        # Playwright: Chromium, WebKit, iPad emulado
```

Reglas del proyecto en [AGENTS.md](AGENTS.md); diseño en [DESIGN.md](DESIGN.md).
