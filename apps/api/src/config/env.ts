import { z } from "zod";

const DEFAULT_PORT = 3000;
const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;

/** Un origen sin ruta, como lo compara el navegador (`https://trazo.seiyadev.com`). */
// zod evalúa el refine aunque z.url() haya fallado: URL.canParse evita que `new URL` truene.
const originSchema = z.url().refine((value) => URL.canParse(value) && new URL(value).origin === value, {
  message: "Debe ser un origen sin ruta ni barra final, p. ej. https://trazo.seiyadev.com",
});

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(DEFAULT_PORT),
  APP_ORIGIN: originSchema,
  LOG_LEVEL: z.enum(LOG_LEVELS).default("info"),
});

export type Env = z.infer<typeof envSchema>;

/** Falla al arrancar con un mensaje legible: una API mal configurada no debe atender tráfico. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Configuración inválida de la API:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
