/**
 * Rutas que atiende la API en el mismo origen que la app. El service worker no debe
 * responder con index.html a una navegación hacia ellas (p. ej. el callback de OAuth),
 * y en desarrollo Vite las reenvía a la API, igual que Caddy en producción.
 */
export const API_PATH = "/api";
export const WS_PATH = "/ws";

/** La ruta exacta o cualquier subruta o consulta, pero no prefijos como "/apiary". */
function serverPathPattern(path: string): RegExp {
  return new RegExp(`^${path}(?:[/?]|$)`);
}

export const API_PATH_PATTERN = serverPathPattern(API_PATH);
export const WS_PATH_PATTERN = serverPathPattern(WS_PATH);
export const SERVER_PATH_PATTERNS: readonly RegExp[] = [API_PATH_PATTERN, WS_PATH_PATTERN];

/** Recibe `pathname + search`, que es lo que Workbox compara con su denylist. */
export function isServerPath(pathAndSearch: string): boolean {
  return SERVER_PATH_PATTERNS.some((pattern) => pattern.test(pathAndSearch));
}
