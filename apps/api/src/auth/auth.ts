import { passkey } from "@better-auth/passkey";
import { AUTH_BASE_PATH } from "@trazo/shared";
import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Env } from "../config/env.js";
import type { Database } from "../db/database.js";
import { TRUSTED_PROXY_RANGES } from "../http/trusted-proxies.js";
import * as authSchema from "../db/schema/auth.js";
import { checkProvisioning } from "./provisioning.js";
import { testAuthPlugin } from "./test-auth-plugin.js";

const APP_NAME = "trazo";
const DAY_SECONDS = 24 * 60 * 60;
/** Sesión larga: es una app personal en dispositivos propios; se renueva al usarla. */
const SESSION_EXPIRES_SECONDS = 60 * DAY_SECONDS;
const SESSION_REFRESH_SECONDS = DAY_SECONDS;

export function createAuth(env: Env, db: Database) {
  const origin = new URL(env.APP_ORIGIN);
  const plugins: BetterAuthPlugin[] = [
    // El rpID es el host sin puerto: las passkeys de localhost no sirven en producción y viceversa.
    passkey({ rpID: origin.hostname, rpName: APP_NAME, origin: env.APP_ORIGIN }),
  ];
  if (env.E2E_TEST_AUTH) plugins.push(testAuthPlugin());

  // Sin credenciales (desarrollo recién clonado) GitHub no se ofrece; producción las exige.
  const githubConfigured = Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET);

  return betterAuth({
    appName: APP_NAME,
    baseURL: env.APP_ORIGIN,
    basePath: AUTH_BASE_PATH,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.APP_ORIGIN],
    database: drizzleAdapter(db, { provider: "pg", schema: authSchema }),
    socialProviders: githubConfigured
      ? { github: { clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET } }
      : {},
    user: {
      validateUserInfo: ({ source }) => checkProvisioning(source, env.ALLOWED_GITHUB_IDS),
    },
    session: { expiresIn: SESSION_EXPIRES_SECONDS, updateAge: SESSION_REFRESH_SECONDS },
    // Sin correo y contraseña: solo GitHub (allowlist) y passkeys registradas por ese usuario.
    emailAndPassword: { enabled: false },
    advanced: {
      // Detrás de Traefik y Caddy, X-Forwarded-For trae «cliente, traefik»: sin los saltos de
      // confianza better-auth descarta las cabeceras con más de una IP y no encuentra al cliente.
      ipAddress: { ipAddressHeaders: ["x-forwarded-for"], trustedProxies: [...TRUSTED_PROXY_RANGES] },
      // `Secure` y prefijo `__Secure-` solo sobre https; en http://localhost el navegador las rechazaría.
      useSecureCookies: origin.protocol === "https:",
    },
    telemetry: { enabled: false },
    plugins,
  });
}

export type Auth = ReturnType<typeof createAuth>;
