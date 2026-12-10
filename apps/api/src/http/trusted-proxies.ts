/**
 * Saltos en los que se confía para leer la IP del cliente de `X-Forwarded-For`: Caddy y Traefik
 * viven en redes privadas de Docker. Son los rangos de `loopback, linklocal, uniquelocal` de
 * Express escritos como CIDR, para que Express y better-auth confíen en los mismos saltos.
 */
export const TRUSTED_PROXY_RANGES: readonly string[] = [
  "127.0.0.0/8",
  "::1/128",
  "169.254.0.0/16",
  "fe80::/10",
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "fc00::/7",
];
