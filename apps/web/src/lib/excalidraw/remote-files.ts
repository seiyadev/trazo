import { blobToDataURL } from "@/lib/blob";
import type { BinaryFileData } from "@/lib/excalidraw/types";

const DEFAULT_IMAGE_TYPE = "image/png";

/** Ids de imagen que usan los elementos y aún no se cargaron. */
export function missingImageIds(elements: readonly unknown[], loaded: ReadonlySet<string>): string[] {
  const ids = new Set<string>();
  for (const element of elements as { type?: unknown; fileId?: unknown; isDeleted?: unknown }[]) {
    if (element.type === "image" && typeof element.fileId === "string" && !element.isDeleted && !loaded.has(element.fileId)) {
      ids.add(element.fileId);
    }
  }
  return [...ids];
}

/** Bytes bajados del servidor → archivo de Excalidraw (dataURL). */
export async function toBinaryFile(id: string, blob: Blob, created = Date.now()): Promise<BinaryFileData> {
  const mimeType = (blob.type || DEFAULT_IMAGE_TYPE) as BinaryFileData["mimeType"];
  return { id: id as BinaryFileData["id"], mimeType, dataURL: (await blobToDataURL(blob)) as BinaryFileData["dataURL"], created };
}
