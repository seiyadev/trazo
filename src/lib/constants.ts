/** Brand name — the only place it is defined. */
export const APP_NAME = "Trazo";

/** Pinned upstream version (package.json pins the same exact version). */
export const EXCALIDRAW_VERSION = "0.18.1";

/** From package.json, injected by Vite (`define`). */
export const APP_VERSION = __APP_VERSION__;

/** Canonical origin. Board data lives in the browser storage of this origin. */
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
/** localStorage key read by the inline script in index.html (no theme flash). */
export const THEME_STORAGE_KEY = "trazo:theme";

export const DEFAULT_BOARD_TITLE = "Sin título";

/** Autosave debounce (excalidraw.com uses 300 ms). */
export const SAVE_DEBOUNCE_MS = 300;
/** Delay before regenerating a board thumbnail after a save. */
export const THUMBNAIL_DELAY_MS = 3000;
/** Longest side of a thumbnail, in px. */
export const THUMBNAIL_MAX_SIZE = 480;

/**
 * Freehand strokes in one board before the performance notice shows.
 * Excalidraw freezes around 1000+ strokes (excalidraw/excalidraw#5788).
 */
export const FREEDRAW_WARN_THRESHOLD = 800;

/** Days a board stays in the trash before it is purged on app start. */
export const TRASH_RETENTION_DAYS = 30;
/** Days without a backup (while boards changed) before the reminder shows. */
export const BACKUP_REMINDER_DAYS = 14;

/** Boards listed under "Recientes". */
export const RECENT_LIMIT = 24;

const DAY_MS = 24 * 60 * 60 * 1000;
export const days = (n: number) => n * DAY_MS;
