import { z } from "zod";
import { syncElementSchema } from "./elements.js";
import { isStamp } from "./hlc.js";
import { syncBoardSchema, syncFolderSchema, syncLibraryItemSchema, syncTagSchema } from "./records.js";

/** Un push no pasa de esto: el cliente parte su trabajo por tablero. */
export const PUSH_MAX_BYTES = 5 * 1024 * 1024;
/** Filas por página de pull (aproximado: una página nunca parte un `rev`). */
export const PULL_PAGE_ROWS = 2000;
/** Tope por imagen subida (Excalidraw ya reduce las fotos grandes). */
export const FILE_MAX_BYTES = 10 * 1024 * 1024;
/** Días que un tablero pasa en la papelera antes de borrarse (igual que la app local). */
export const TRASH_RETENTION_DAYS = 30;

const idSchema = z.string().min(1).max(128);

export const scenePushSchema = z.object({
  boardId: idSchema,
  elements: z.array(syncElementSchema),
});

/** Borrado definitivo condicionado: solo si el tablero sigue en la papelera con ese sello. */
export const purgeRequestSchema = z.object({
  boardId: idSchema,
  trashedClock: z.string().refine(isStamp),
});

export const pushRequestSchema = z.object({
  epoch: z.string().nullable(),
  boards: z.array(syncBoardSchema),
  folders: z.array(syncFolderSchema),
  tags: z.array(syncTagSchema),
  library: z.array(syncLibraryItemSchema),
  scenes: z.array(scenePushSchema),
  purges: z.array(purgeRequestSchema),
});

export const pushResponseSchema = z.object({
  epoch: z.string(),
  rev: z.number().int().nonnegative(),
  /** Elementos donde el servidor tiene una versión que gana: el cliente la adopta. */
  rejected: z.record(z.string(), z.array(syncElementSchema)),
  /** Imágenes referenciadas que el servidor aún no tiene: el cliente debe subirlas. */
  missingFileIds: z.array(z.string()),
});

export const pullQuerySchema = z.object({
  epoch: z.string().optional(),
  since: z.coerce.number().int().nonnegative().default(0),
  limit: z.coerce.number().int().positive().max(PULL_PAGE_ROWS).default(PULL_PAGE_ROWS),
});

export const pullResponseSchema = z.object({
  epoch: z.string(),
  /** Hasta dónde cubre esta página; el siguiente pull usa `since = rev`. */
  rev: z.number().int().nonnegative(),
  /** El epoch del cliente no coincide (servidor restaurado o reiniciado): resincronizar todo. */
  reset: z.boolean(),
  boards: z.array(syncBoardSchema),
  folders: z.array(syncFolderSchema),
  tags: z.array(syncTagSchema),
  library: z.array(syncLibraryItemSchema),
  elements: z.record(z.string(), z.array(syncElementSchema)),
  purged: z.array(z.string()),
  more: z.boolean(),
});

export const fileUploadRequestSchema = z.object({
  id: idSchema,
  mimeType: z.string().min(1).max(100),
  size: z.number().int().positive().max(FILE_MAX_BYTES),
});

export const fileUploadResponseSchema = z.discriminatedUnion("exists", [
  z.object({ exists: z.literal(true) }),
  z.object({ exists: z.literal(false), url: z.string(), headers: z.record(z.string(), z.string()) }),
]);

export const fileCommitResponseSchema = z.object({ ok: z.literal(true) });

export type ScenePush = z.infer<typeof scenePushSchema>;
export type PurgeRequest = z.infer<typeof purgeRequestSchema>;
export type PushRequest = z.infer<typeof pushRequestSchema>;
export type PushResponse = z.infer<typeof pushResponseSchema>;
export type PullQuery = z.infer<typeof pullQuerySchema>;
export type PullResponse = z.infer<typeof pullResponseSchema>;
export type FileUploadRequest = z.infer<typeof fileUploadRequestSchema>;
export type FileUploadResponse = z.infer<typeof fileUploadResponseSchema>;
