import { z } from "zod";
import { compareStamps, isStamp, type Stamp } from "./hlc.js";

const idSchema = z.string().min(1).max(128);
const stampSchema = z.string().refine(isStamp, "Sello HLC inválido");
const MAX_TITLE = 500;
const MAX_NAME = 200;
const MAX_TAGS_PER_BOARD = 200;

export const BOARD_FIELDS = ["title", "folderId", "tagIds", "favoritedAt", "trashedAt", "appState"] as const;
export const FOLDER_FIELDS = ["name", "position"] as const;
export const TAG_FIELDS = ["name", "color"] as const;

export type BoardField = (typeof BOARD_FIELDS)[number];
export type FolderField = (typeof FOLDER_FIELDS)[number];
export type TagField = (typeof TAG_FIELDS)[number];

function clocksSchema<F extends readonly [string, ...string[]]>(fields: F) {
  return z.object(Object.fromEntries(fields.map((field) => [field, stampSchema])) as Record<F[number], typeof stampSchema>);
}

/** Lo que el tablero comparte entre dispositivos (sin `openedAt`, miniatura ni búsqueda). */
export const syncBoardSchema = z.object({
  id: idSchema,
  title: z.string().max(MAX_TITLE),
  folderId: idSchema.nullable(),
  tagIds: z.array(idSchema).max(MAX_TAGS_PER_BOARD),
  favoritedAt: z.number().nullable(),
  trashedAt: z.number().nullable(),
  createdAt: z.number(),
  /** Último cambio de contenido (máximo `updated` de sus elementos). */
  contentUpdatedAt: z.number(),
  /** appState persistido del tablero (fondo, cuadrícula). */
  appState: z.record(z.string(), z.unknown()),
  clocks: clocksSchema(BOARD_FIELDS),
});

export const syncFolderSchema = z.object({
  id: idSchema,
  name: z.string().max(MAX_NAME),
  position: z.number(),
  createdAt: z.number(),
  clocks: clocksSchema(FOLDER_FIELDS),
  /** Borrar gana sobre cualquier edición. */
  deleted: z.boolean(),
});

export const syncTagSchema = z.object({
  id: idSchema,
  name: z.string().max(MAX_NAME),
  color: z.string().max(32),
  createdAt: z.number(),
  clocks: clocksSchema(TAG_FIELDS),
  deleted: z.boolean(),
});

/** Un elemento de la biblioteca de Excalidraw: inmutable salvo su borrado. */
export const syncLibraryItemSchema = z.object({
  id: idSchema,
  data: z.record(z.string(), z.unknown()),
  createdAt: z.number(),
  deleted: z.boolean(),
});

export type SyncBoard = z.infer<typeof syncBoardSchema>;
export type SyncFolder = z.infer<typeof syncFolderSchema>;
export type SyncTag = z.infer<typeof syncTagSchema>;
export type SyncLibraryItem = z.infer<typeof syncLibraryItemSchema>;

type Clocked<F extends string> = { clocks: Record<F, Stamp> } & Record<F, unknown>;

/**
 * Último escritor gana por campo: cada campo toma el valor con el sello más reciente.
 * Un renombrado en un dispositivo y un cambio de carpeta en otro sobreviven los dos.
 */
export function mergeFields<F extends string, R extends Clocked<F>>(local: R, remote: R, fields: readonly F[]): R {
  const merged = { ...local, clocks: { ...local.clocks } };
  for (const field of fields) {
    if (compareStamps(remote.clocks[field], local.clocks[field]) > 0) {
      (merged as Record<F, unknown>)[field] = remote[field];
      merged.clocks[field] = remote.clocks[field];
    }
  }
  return merged;
}

/** Combina dos versiones de un tablero (campos con reloj + lo que solo crece). */
export function mergeBoards(local: SyncBoard, remote: SyncBoard): SyncBoard {
  return {
    ...mergeFields(local, remote, BOARD_FIELDS),
    createdAt: Math.min(local.createdAt, remote.createdAt),
    contentUpdatedAt: Math.max(local.contentUpdatedAt, remote.contentUpdatedAt),
  };
}

export function mergeFolders(local: SyncFolder, remote: SyncFolder): SyncFolder {
  return { ...mergeFields(local, remote, FOLDER_FIELDS), deleted: local.deleted || remote.deleted };
}

export function mergeTags(local: SyncTag, remote: SyncTag): SyncTag {
  return { ...mergeFields(local, remote, TAG_FIELDS), deleted: local.deleted || remote.deleted };
}

export function mergeLibraryItems(local: SyncLibraryItem, remote: SyncLibraryItem): SyncLibraryItem {
  return { ...local, deleted: local.deleted || remote.deleted };
}

/** Igualdad estructural de lo que se sincroniza, para no reescribir filas que no cambiaron. */
export function sameRecord(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
