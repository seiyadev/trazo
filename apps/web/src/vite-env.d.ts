/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

declare const __APP_VERSION__: string;

interface Window {
  /** Desde dónde carga Excalidraw sus fuentes (se define en index.html). */
  EXCALIDRAW_ASSET_PATH?: string | string[];
}
