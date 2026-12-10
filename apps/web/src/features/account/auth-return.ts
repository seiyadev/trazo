import { AUTH_FAILED_PARAM, AUTH_FAILED_VALUE } from "@/features/account/auth-client";
import type { AppErrorCode } from "@/lib/errors";

/** Parámetro que better-auth agrega con el motivo del fallo. */
const ERROR_PARAM = "error";
const NOT_ALLOWED = "not_allowed";

/**
 * Lee el regreso fallido de GitHub (`/?auth=failed&error=…`). Devuelve el código a mostrar y
 * la URL sin esos parámetros, para no repetir el aviso al recargar.
 */
export function readAuthReturn(url: URL): { error: AppErrorCode; cleanUrl: string } | null {
  if (url.searchParams.get(AUTH_FAILED_PARAM) !== AUTH_FAILED_VALUE) return null;
  const reason = url.searchParams.get(ERROR_PARAM)?.toLowerCase();
  const clean = new URL(url);
  clean.searchParams.delete(AUTH_FAILED_PARAM);
  clean.searchParams.delete(ERROR_PARAM);
  return {
    error: reason === NOT_ALLOWED ? "auth/not-allowed" : "auth/failed",
    cleanUrl: `${clean.pathname}${clean.search}${clean.hash}`,
  };
}
