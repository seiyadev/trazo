import { API_PREFIX, type ApiErrorCode, apiErrorSchema } from "@trazo/shared";
import type { z } from "zod";

import { AppError, type AppErrorCode } from "@/lib/errors";

const API_ERROR_TO_APP: Partial<Record<ApiErrorCode, AppErrorCode>> = {
  unauthorized: "auth/required",
  forbidden: "auth/forbidden",
  rate_limited: "server/unavailable",
  internal: "server/unavailable",
};

const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_SERVER_ERROR = 500;

export interface ApiRequest<S extends z.ZodType> {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  /** Valida la respuesta: un servidor de otra versión no debe colar datos con otra forma. */
  schema: S;
  signal?: AbortSignal;
  /** Qué significa un 404 en esta llamada (por defecto, una petición rechazada). */
  notFound?: AppErrorCode;
  /** Qué significan otros estados en esta llamada (p. ej. un 403 de una sala sin imágenes). */
  statusErrors?: Partial<Record<number, AppErrorCode>>;
  /** Cabeceras propias (p. ej. el token de una sala). */
  headers?: Record<string, string>;
  /** La petición sigue aunque la página se cierre (cuerpo de 64 KiB como mucho). */
  keepalive?: boolean;
}

/**
 * fetch al API del mismo origen (cookie de sesión incluida). Todo fallo llega como `AppError`
 * con un código que la UI traduce; nunca con texto del servidor.
 */
export async function apiFetch<S extends z.ZodType>(path: string, request: ApiRequest<S>): Promise<z.output<S>> {
  const response = await send(path, request);
  if (response.status === HTTP_NOT_FOUND && request.notFound) throw new AppError(request.notFound);
  const known = request.statusErrors?.[response.status];
  if (!response.ok) throw new AppError(known ?? (await errorCodeFor(response)));
  const payload: unknown = await response.json().catch(() => undefined);
  const parsed = request.schema.safeParse(payload);
  if (!parsed.success) throw new AppError("server/rejected");
  return parsed.data;
}

async function send(path: string, { method = "GET", body, signal, headers, keepalive }: ApiRequest<z.ZodType>): Promise<Response> {
  return sendRaw(path, {
    method,
    headers: body === undefined ? headers : { ...headers, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    keepalive,
  });
}

/** fetch al API sin interpretar la respuesta (para 304 y cabeceras propias); los fallos de red ya son `AppError`. */
export async function sendRaw(path: string, init: RequestInit): Promise<Response> {
  const { signal } = init;
  try {
    return await fetch(`/${API_PREFIX}${path}`, {
      ...init,
      credentials: "same-origin",
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    // fetch solo rechaza por red: sin conexión, o el servidor no responde.
    throw new AppError(navigator.onLine === false ? "network/offline" : "server/unavailable", { cause: error });
  }
}

export async function errorCodeFor(response: Response): Promise<AppErrorCode> {
  const payload: unknown = await response.json().catch(() => undefined);
  const parsed = apiErrorSchema.safeParse(payload);
  if (parsed.success) return API_ERROR_TO_APP[parsed.data.code] ?? "server/rejected";
  // Sin `{ code }`: respondió un proxy (API caída) o algo ajeno a la API.
  if (response.status === HTTP_UNAUTHORIZED) return "auth/required";
  if (response.status === HTTP_FORBIDDEN) return "auth/forbidden";
  return response.status >= HTTP_SERVER_ERROR ? "server/unavailable" : "server/rejected";
}
