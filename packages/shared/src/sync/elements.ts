import { z } from "zod";

/** Ids de Excalidraw (nanoid) y de trazo: cortos; el tope evita llaves absurdas en Postgres. */
const MAX_ID_LENGTH = 128;

/**
 * Elemento de Excalidraw tal como viaja: se validan los campos que usa el merge y el resto
 * pasa intacto (trazo nunca interpreta la forma de un elemento).
 */
export const syncElementSchema = z.looseObject({
  id: z.string().min(1).max(MAX_ID_LENGTH),
  type: z.string().min(1).max(64),
  version: z.number().int().nonnegative(),
  versionNonce: z.number().int(),
  isDeleted: z.boolean(),
  index: z.string().nullable().optional(),
  updated: z.number().optional(),
  fileId: z.string().nullable().optional(),
});

export type SyncElement = z.infer<typeof syncElementSchema>;

export interface ElementVersion {
  version: number;
  versionNonce: number;
  isDeleted?: boolean;
}

/**
 * Regla de Excalidraw (`reconcileElements`): gana la versión mayor; con la misma versión,
 * el `versionNonce` menor. En empate total (no debería pasar: es la misma escritura) gana el
 * borrado, para que el resultado no dependa del orden de llegada.
 */
export function elementWins(incoming: ElementVersion, current: ElementVersion | undefined): boolean {
  if (!current) return true;
  if (incoming.version !== current.version) return incoming.version > current.version;
  if (incoming.versionNonce !== current.versionNonce) return incoming.versionNonce < current.versionNonce;
  return incoming.isDeleted === true && current.isDeleted !== true;
}

/** Igual a: mismo par versión/nonce (la misma escritura). */
export function sameVersion(a: ElementVersion, b: ElementVersion | undefined): boolean {
  return b !== undefined && a.version === b.version && a.versionNonce === b.versionNonce;
}

/**
 * Combina dos conjuntos de elementos por id con la regla de Excalidraw. Conmutativo,
 * asociativo e idempotente: el orden de llegada no cambia el resultado.
 */
export function mergeElementMaps<E extends ElementVersion & { id: string }>(
  current: ReadonlyMap<string, E>,
  incoming: Iterable<E>,
): { merged: Map<string, E>; changed: E[] } {
  const merged = new Map(current);
  const changed: E[] = [];
  for (const element of incoming) {
    if (elementWins(element, merged.get(element.id))) {
      merged.set(element.id, element);
      changed.push(element);
    }
  }
  return { merged, changed };
}

export function toElementMap<E extends { id: string }>(elements: Iterable<E>): Map<string, E> {
  const map = new Map<string, E>();
  for (const element of elements) map.set(element.id, element);
  return map;
}

/** Orden de Excalidraw: índice fraccionario (comparación de texto), luego id. */
export function compareElementOrder(
  a: { index?: string | null; id: string },
  b: { index?: string | null; id: string },
): number {
  const left = a.index ?? "";
  const right = b.index ?? "";
  if (left !== right) return left < right ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Una lápida no necesita el contenido: solo lo que decide el merge y el orden. */
export function compactTombstone(element: SyncElement): SyncElement {
  return {
    id: element.id,
    type: element.type,
    version: element.version,
    versionNonce: element.versionNonce,
    isDeleted: true,
    index: element.index ?? null,
  };
}

/** Imagen referenciada por un elemento visible (para subir, bajar y el GC de archivos). */
export function referencedFileId(element: SyncElement): string | null {
  if (element.isDeleted || element.type !== "image") return null;
  return typeof element.fileId === "string" && element.fileId ? element.fileId : null;
}

/** Último cambio de contenido: el `updated` mayor (no la hora en que llegó el sync). */
export function latestUpdate(elements: Iterable<{ updated?: number }>, fallback: number): number {
  let latest = fallback;
  for (const element of elements) {
    if (typeof element.updated === "number" && element.updated > latest) latest = element.updated;
  }
  return latest;
}
