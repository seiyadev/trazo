import { AUTH_BASE_PATH } from "@trazo/shared";

import { AppError } from "@/lib/errors";

type AuthClient = Awaited<ReturnType<typeof createClient>>;

/** Código que devuelve la API cuando la cuenta de GitHub no está en la allowlist. */
const NOT_ALLOWED = "not_allowed";
/** Códigos del cliente de passkeys cuando el usuario cierra el diálogo del sistema. */
const CANCELLED_CODES = new Set(["AUTH_CANCELLED", "ERROR_CEREMONY_ABORTED", "ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY"]);
/** Parámetro con el que GitHub regresa a la app tras un inicio fallido. */
export const AUTH_FAILED_PARAM = "auth";
export const AUTH_FAILED_VALUE = "failed";

async function createClient() {
  const [{ createAuthClient }, { passkeyClient }] = await Promise.all([
    import("better-auth/client"),
    import("@better-auth/passkey/client"),
  ]);
  return createAuthClient({
    baseURL: window.location.origin,
    basePath: AUTH_BASE_PATH,
    plugins: [passkeyClient()],
  });
}

let clientPromise: Promise<AuthClient> | null = null;

/** Carga perezosa: el cliente de better-auth solo baja cuando se usa la cuenta. */
export function loadAuthClient(): Promise<AuthClient> {
  clientPromise ??= createClient().catch((error: unknown) => {
    clientPromise = null;
    throw error;
  });
  return clientPromise;
}

interface AuthResult<T> {
  data: T | null;
  error: { code?: string; status?: number } | null;
}

/** Convierte el `{ data, error }` de better-auth en un valor o un `AppError` traducible. */
export function unwrap<T>(result: AuthResult<T>): T {
  if (!result.error) return result.data as T;
  const code = result.error.code ?? "";
  if (code.toLowerCase() === NOT_ALLOWED) throw new AppError("auth/not-allowed");
  if (CANCELLED_CODES.has(code)) throw new AppError("auth/cancelled");
  if (result.error.status === 401) throw new AppError("auth/required");
  throw new AppError("auth/failed");
}

/** URL a la que GitHub regresa si el inicio falla; la app lo detecta y avisa. */
export function authErrorCallbackPath(): string {
  return `/?${AUTH_FAILED_PARAM}=${AUTH_FAILED_VALUE}`;
}
