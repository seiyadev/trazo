import type { BrowserContext } from "@playwright/test";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { compose, REPO_ROOT } from "./compose.ts";

// El stack corre en producción: el inicio de sesión de prueba está prohibido ahí. Las pruebas
// crean la sesión como lo haría un inicio de sesión real (fila en Postgres + cookie firmada con
// el secreto de better-auth), sin tocar código de producción.

const SESSION_COOKIE = "better-auth.session_token";
/** Dominio reservado (RFC 2606): `cleanupStackUsers` borra solo estas cuentas. */
const STACK_EMAIL_DOMAIN = "stack.trazo.test";
const SESSION_TOKEN_BYTES = 24;

/** Variables del `.env` de la raíz (el mismo que lee `docker compose`). */
export function readRootEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of readFileSync(join(REPO_ROOT, ".env"), "utf8").split("\n")) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    env[match[1]!] = match[2]!.replace(/^(["'])(.*)\1$/, "$2");
  }
  return env;
}

/** SQL en el Postgres del stack; los valores van como variables de psql (`:'nombre'`), nunca pegados. */
function psql(sql: string, vars: Record<string, string> = {}): string {
  const env = readRootEnv();
  const args = ["exec", "-T", "postgres", "psql", "-X", "-q", "-v", "ON_ERROR_STOP=1"];
  args.push("-U", env.POSTGRES_USER || "trazo", "-d", env.POSTGRES_DB || "trazo");
  for (const [name, value] of Object.entries(vars)) args.push("-v", `${name}=${value}`);
  return compose(args, sql);
}

/** Valor de la cookie de sesión de better-auth: `token.firma` con HMAC-SHA256 del secreto. */
export function signedSessionCookie(token: string, secret: string): string {
  const signature = createHmac("sha256", secret).update(token).digest("base64");
  return encodeURIComponent(`${token}.${signature}`);
}

/**
 * Inicia sesión en el contexto con la cuenta `key` (la misma `key` en dos contextos es la misma
 * cuenta: dos dispositivos). La cuenta se crea la primera vez.
 */
export async function signInOnStack(context: BrowserContext, baseURL: string, key: string, name = "Ana"): Promise<void> {
  const secret = readRootEnv().BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET vacío en el .env de la raíz");
  const token = randomBytes(SESSION_TOKEN_BYTES).toString("base64url");
  psql(
    `insert into "user" (id, name, email, email_verified) values (:'user_id', :'name', :'email', true)
       on conflict (id) do nothing;
     insert into session (id, token, user_id, expires_at, updated_at)
       values (:'session_id', :'token', :'user_id', now() + interval '1 day', now());`,
    { user_id: `stack-${key}`, name, email: `${key}@${STACK_EMAIL_DOMAIN}`, session_id: randomUUID(), token },
  );
  await context.addCookies([
    { name: SESSION_COOKIE, value: signedSessionCookie(token, secret), url: baseURL, httpOnly: true, sameSite: "Lax" },
  ]);
}

export function newStackUserKey(): string {
  return `stack-${randomUUID().slice(0, 12)}`;
}

/** Borra las cuentas de prueba; sus datos (tableros, salas, copias…) caen en cascada. */
export function cleanupStackUsers(): void {
  psql(`delete from "user" where email like :'pattern';`, { pattern: `%@${STACK_EMAIL_DOMAIN}` });
}
