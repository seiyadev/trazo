import { db } from "@/lib/db/schema";
import type { ThumbnailImages } from "@/lib/db/thumbnails";
import type { FileRecord } from "@/lib/db/types";
import type { ExcalidrawElement } from "@/lib/excalidraw/types";

export async function resetDb() {
  await Promise.all(db.tables.map((table) => table.clear()));
}

let seq = 0;

/** Objetos de elemento mínimos: solo los campos que lee la app. */
export function el(partial: Record<string, unknown> & { type: string }): ExcalidrawElement {
  seq += 1;
  return {
    id: `el-${seq}`,
    version: 1,
    versionNonce: seq,
    isDeleted: false,
    ...partial,
  } as unknown as ExcalidrawElement;
}

export const textEl = (text: string, extra: Record<string, unknown> = {}) =>
  el({ type: "text", text, originalText: text, ...extra });

export const imageEl = (fileId: string) => el({ type: "image", fileId });

export const freedrawEl = () => el({ type: "freedraw" });

export function fileRecord(id: string, content = id): FileRecord {
  return {
    id,
    mimeType: "image/png",
    data: new TextEncoder().encode(content).buffer,
    created: 1,
    lastRetrieved: 1,
  };
}

/** Miniatura en ambos temas, con bytes distintos para saber cuál se guardó en cada campo. */
export function thumbnailImages(): ThumbnailImages {
  return {
    light: new Blob(["light-png"], { type: "image/png" }),
    dark: new Blob(["dark-png"], { type: "image/png" }),
  };
}

export const decodeBytes = (data: ArrayBuffer | undefined) => (data ? new TextDecoder().decode(data) : undefined);

/** Sustituto determinista de hashElementsVersion de Excalidraw. */
export function fakeHash(elements: readonly ExcalidrawElement[]): number {
  let hash = 5381;
  for (const element of elements) hash = (hash * 33) ^ (element.versionNonce + element.version);
  return hash >>> 0;
}
