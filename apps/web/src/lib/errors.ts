/**
 * Errores esperados de la lógica pura. Llevan un código en vez de texto: la UI lo
 * traduce al idioma activo (src/i18n), así lib/ no contiene copy de interfaz.
 */
export const APP_ERROR_CODES = [
  "backup/invalid-zip",
  "backup/not-trazo",
  "backup/unsupported",
  "file/invalid-excalidraw",
  "file/unreadable",
  "file/unknown-format",
  "board/no-content",
  "board/empty",
  "network/offline",
  "server/unavailable",
  "server/rejected",
  "storage/upload-failed",
  "auth/required",
  "auth/forbidden",
  "auth/not-allowed",
  "auth/failed",
  "auth/cancelled",
  "share/not-found",
  "share/board-not-synced",
  "room/not-found",
  "room/full",
  "room/images-off",
  "room/images-quota",
  "room/image-unsupported",
] as const;

export type AppErrorCode = (typeof APP_ERROR_CODES)[number];

export class AppError extends Error {
  readonly code: AppErrorCode;

  constructor(code: AppErrorCode, options?: ErrorOptions) {
    super(code, options);
    this.name = "AppError";
    this.code = code;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}
