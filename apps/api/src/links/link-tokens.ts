import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** Para qué es el enlace: separa los dominios del HMAC (un token de lectura no abre una sala). */
export type LinkPurpose = "share" | "room";

const ID_BYTES = 12;

/** Id público del enlace: 96 bits aleatorios, sin sentido por sí solo. */
export function newLinkId(): string {
  return randomBytes(ID_BYTES).toString("base64url");
}

/**
 * El token se deriva del id con el secreto del servidor en vez de guardarse: el dueño puede
 * volver a copiar el enlace desde cualquier dispositivo y una copia de la base no basta para
 * abrirlo. Rotar `BETTER_AUTH_SECRET` invalida todos los enlaces (y las sesiones).
 */
export function deriveLinkToken(secret: string, purpose: LinkPurpose, id: string): string {
  return createHmac("sha256", secret).update(`trazo-link\n${purpose}\n${id}`).digest("base64url");
}

/** Comparación en tiempo constante: no filtra cuántos caracteres acertó quien prueba tokens. */
export function linkTokenMatches(secret: string, purpose: LinkPurpose, id: string, given: string | undefined): boolean {
  if (!given) return false;
  const expected = Buffer.from(deriveLinkToken(secret, purpose, id));
  const actual = Buffer.from(given);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
