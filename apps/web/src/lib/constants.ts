/** Nombre de la marca: el único lugar donde se define. */
export const APP_NAME = "trazo";

/** Versión upstream fijada (package.json fija la misma versión exacta). */
export const EXCALIDRAW_VERSION = "0.18.1";

/** Proviene de package.json, inyectada por Vite (`define`). */
export const APP_VERSION = __APP_VERSION__;

/** Origen canónico. Los datos de los tableros viven en el almacenamiento del navegador de este origen. */
export const APP_ORIGIN = "https://trazo.seiyadev.com";

export const LABEL_COLORS = [
  "green",
  "yellow",
  "orange",
  "red",
  "purple",
  "blue",
  "sky",
  "lime",
  "pink",
  "black",
] as const;

export type LabelColor = (typeof LABEL_COLORS)[number];

export const THEME_MODES = ["auto", "dark", "light"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];
/** Clave de localStorage leída por el script inline de index.html (sin parpadeo de tema). */
export const THEME_STORAGE_KEY = "trazo:theme";

/** Clave de localStorage del idioma ("auto" = sin clave), leída también por el script inline de index.html. */
export const LANGUAGE_STORAGE_KEY = "trazo:lang";

/** Debounce del autosave (excalidraw.com usa 300 ms). */
export const SAVE_DEBOUNCE_MS = 300;
/** Espera antes de regenerar la miniatura de un tablero tras guardar. */
export const THUMBNAIL_DELAY_MS = 3000;
/** Lado más largo de una miniatura, en px. */
export const THUMBNAIL_MAX_SIZE = 480;

/**
 * Trazos a mano alzada en un tablero antes de mostrar el aviso de rendimiento.
 * Excalidraw se congela alrededor de 1000+ trazos (excalidraw/excalidraw#5788).
 */
export const FREEDRAW_WARN_THRESHOLD = 800;

/** Días que un tablero permanece en la papelera antes de purgarse al iniciar la app. */
export const TRASH_RETENTION_DAYS = 30;
/** Días sin respaldo (con tableros modificados) antes de mostrar el recordatorio. */
export const BACKUP_REMINDER_DAYS = 14;

/** Tableros listados en "Recientes". */
export const RECENT_LIMIT = 24;

const DAY_MS = 24 * 60 * 60 * 1000;
export const days = (n: number) => n * DAY_MS;
