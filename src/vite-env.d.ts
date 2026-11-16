/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

declare const __APP_VERSION__: string;

interface Window {
  /** Where Excalidraw loads its fonts from (set in index.html). */
  EXCALIDRAW_ASSET_PATH?: string | string[];
}
