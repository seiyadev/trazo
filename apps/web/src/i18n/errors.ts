import type { Messages } from "@/i18n/messages";
import { isAppError } from "@/lib/errors";

/** Errores de IndexedDB/Dexie que el usuario puede resolver con una indicación concreta. */
const KNOWN_ERRORS: Record<string, keyof Messages["errors"]> = {
  MissingAPIError: "storageUnavailable",
  OpenFailedError: "storageUnavailable",
  InvalidStateError: "storageUnavailable",
  SecurityError: "storageUnavailable",
  QuotaExceededError: "quotaExceeded",
  DatabaseClosedError: "databaseClosed",
};

function errorName(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  // Dexie envuelve el error nativo en `inner` (p. ej. QuotaExceededError dentro de AbortError).
  const inner = (error as Error & { inner?: unknown }).inner;
  return inner instanceof Error && KNOWN_ERRORS[inner.name] ? inner.name : error.name;
}

/** Texto traducido para mostrar un error; nunca el mensaje crudo en inglés de Dexie o Excalidraw. */
export function errorMessage(error: unknown, t: Messages, fallback: string = t.errors.unknown): string {
  if (isAppError(error)) return t.errors[error.code];
  const known = KNOWN_ERRORS[errorName(error) ?? ""];
  return known ? t.errors[known] : fallback;
}
