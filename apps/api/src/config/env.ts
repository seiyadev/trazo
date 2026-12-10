import { z } from "zod";

const DEFAULT_PORT = 3000;
/** Lo que un reinicio solapado (el contenedor viejo aún cerrando) tarda en soltar el candado. */
const DEFAULT_INSTANCE_LOCK_WAIT_SECONDS = 30;
/** Por IP y minuto. Holgado: un dispositivo sincronizando hace varias peticiones seguidas. */
const DEFAULT_RATE_LIMIT_PER_MINUTE = 600;
const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;
/** better-auth firma cookies con HMAC: menos de 32 caracteres sería adivinable. */
const MIN_SECRET_LENGTH = 32;
const PGLITE_PREFIX = "pglite:";
/** `S3_ENDPOINT=memory` (o vacío fuera de producción): objetos en memoria, solo pruebas y e2e. */
export const MEMORY_STORAGE = "memory";

/** Un origen sin ruta, como lo compara el navegador (`https://trazo.seiyadev.com`). */
// zod evalúa el refine aunque z.url() haya fallado: URL.canParse evita que `new URL` truene.
const originSchema = z.url().refine((value) => URL.canParse(value) && new URL(value).origin === value, {
  message: "Debe ser un origen sin ruta ni barra final, p. ej. https://trazo.seiyadev.com",
});

/**
 * `postgres://…` en producción y desarrollo; `pglite:memory` (o `pglite:<carpeta>`) solo
 * para pruebas y el e2e, sin Postgres real.
 */
const databaseUrlSchema = z
  .string()
  .refine((value) => value.startsWith(PGLITE_PREFIX) || /^postgres(ql)?:\/\//.test(value), {
    message: "Debe ser postgres://… (o pglite:memory en pruebas)",
  });

/** Ids numéricos de GitHub separados por comas; el id no cambia aunque cambie el usuario. */
const githubIdListSchema = z
  .string()
  .default("")
  .transform((value) => value.split(",").map((id) => id.trim()).filter(Boolean))
  .pipe(z.array(z.string().regex(/^\d+$/, "Cada id de GitHub debe ser numérico")));

const flagSchema = z
  .enum(["0", "1", ""])
  .default("")
  .transform((value) => value === "1");

const optionalString = z.string().default("");

export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(DEFAULT_PORT),
    APP_ORIGIN: originSchema,
    LOG_LEVEL: z.enum(LOG_LEVELS).default("info"),
    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(DEFAULT_RATE_LIMIT_PER_MINUTE),
    DATABASE_URL: databaseUrlSchema,
    /** Espera por el candado de instancia única antes de rendirse (regla 12 de AGENTS.md). */
    INSTANCE_LOCK_WAIT_SECONDS: z.coerce.number().int().nonnegative().default(DEFAULT_INSTANCE_LOCK_WAIT_SECONDS),
    BETTER_AUTH_SECRET: z.string().min(MIN_SECRET_LENGTH, `Mínimo ${MIN_SECRET_LENGTH} caracteres (openssl rand -base64 32)`),
    GITHUB_CLIENT_ID: optionalString,
    GITHUB_CLIENT_SECRET: optionalString,
    ALLOWED_GITHUB_IDS: githubIdListSchema,
    S3_ENDPOINT: optionalString,
    S3_PUBLIC_ENDPOINT: optionalString,
    S3_ACCESS_KEY_ID: optionalString,
    S3_SECRET_ACCESS_KEY: optionalString,
    S3_REGION: z.string().default("auto"),
    S3_BUCKET_FILES: z.string().default("trazo-files"),
    S3_BUCKET_BACKUPS: z.string().default("trazo-backups"),
    /** Solo e2e: habilita un inicio de sesión de prueba sin GitHub. */
    E2E_TEST_AUTH: flagSchema,
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== "production") return;
    // Producción no arranca a medias: sin GitHub o sin allowlist nadie podría entrar.
    const required = ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"] as const;
    for (const key of required) {
      if (!env[key]) ctx.addIssue({ code: "custom", path: [key], message: "Obligatorio en producción" });
    }
    if (env.ALLOWED_GITHUB_IDS.length === 0) {
      ctx.addIssue({ code: "custom", path: ["ALLOWED_GITHUB_IDS"], message: "Obligatorio en producción" });
    }
    if (env.E2E_TEST_AUTH) {
      ctx.addIssue({ code: "custom", path: ["E2E_TEST_AUTH"], message: "Prohibido en producción" });
    }
    if (env.DATABASE_URL.startsWith(PGLITE_PREFIX)) {
      ctx.addIssue({ code: "custom", path: ["DATABASE_URL"], message: "PGlite es solo para pruebas" });
    }
    // Sin S3 real, las imágenes vivirían en memoria y se perderían al reiniciar.
    const s3 = ["S3_ENDPOINT", "S3_PUBLIC_ENDPOINT", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const;
    for (const key of s3) {
      if (!env[key] || env[key] === MEMORY_STORAGE) {
        ctx.addIssue({ code: "custom", path: [key], message: "Obligatorio en producción (S3 o R2)" });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

export function isPgliteUrl(url: string): boolean {
  return url.startsWith(PGLITE_PREFIX);
}

/** `pglite:memory` → base en memoria; `pglite:<ruta>` → carpeta en disco. */
export function pgliteDataDir(url: string): string | undefined {
  const target = url.slice(PGLITE_PREFIX.length);
  return target === "memory" ? undefined : target;
}

/** Falla al arrancar con un mensaje legible: una API mal configurada no debe atender tráfico. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Configuración inválida de la API:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
