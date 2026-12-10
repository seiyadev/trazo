import { z } from "zod";

/** Prefijo de la API en el mismo origen que la app (Caddy y Vite reenvían `/api/*`). */
export const API_PREFIX = "api";

/** Ruta de better-auth bajo el mismo origen. */
export const AUTH_BASE_PATH = `/${API_PREFIX}/auth`;

export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  version: z.string().min(1),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

/**
 * Errores de la API: solo un código estable. La web lo traduce; los mensajes nunca viajan
 * en el cuerpo, así no se filtran detalles internos.
 */
export const API_ERROR_CODES = [
  "unauthorized",
  "forbidden",
  "not_found",
  "invalid_request",
  "payload_too_large",
  "rate_limited",
  "conflict",
  "internal",
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export const apiErrorSchema = z.object({ code: z.enum(API_ERROR_CODES) });

export type ApiError = z.infer<typeof apiErrorSchema>;

/** Lo que la web necesita saber de la sesión (GET /api/me). */
export const accountSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  image: z.string().nullable(),
});

export type Account = z.infer<typeof accountSchema>;

export const serverBackupSchema = z.object({
  id: z.string(),
  createdAt: z.number(),
  size: z.number(),
  boardCount: z.number(),
});

export const serverBackupListSchema = z.object({ backups: z.array(serverBackupSchema) });

export type ServerBackup = z.infer<typeof serverBackupSchema>;
