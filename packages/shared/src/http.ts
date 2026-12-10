import { z } from "zod";

/** Prefijo de la API en el mismo origen que la app (Caddy y Vite reenvían `/api/*`). */
export const API_PREFIX = "api";

export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  version: z.string().min(1),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
