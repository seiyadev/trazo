import { FILE_MAX_BYTES } from "@trazo/shared";

import { db } from "@/lib/db/schema";
import type { BoardId } from "@/lib/db/types";
import { type AppError, type AppErrorCode, isAppError } from "@/lib/errors";
import { publish } from "@/lib/sync/channel";
import { outboxKey, parseOutboxKey } from "@/lib/sync/local-writes";
import type { SyncTransport } from "@/lib/sync/transport";

/** Sube una imagen con la API de archivos de la cuenta; si el servidor ya la tiene, no hace nada. */
export async function uploadFile(transport: SyncTransport, id: string, mimeType: string, data: ArrayBuffer): Promise<void> {
  const upload = await transport.requestUpload({ id, mimeType, size: data.byteLength });
  if (upload.exists) return;
  await transport.putObject(upload.url, upload.headers, data);
  await transport.commitFile(id);
}

/** Fallos que cortan la pasada: sin red, sin servidor o sin sesión, ninguna otra imagen subiría. */
const PASS_STOPPING_CODES: ReadonlySet<AppErrorCode> = new Set(["network/offline", "server/unavailable", "auth/required"]);

export interface PendingUploadsResult {
  uploaded: number;
  /** El primer fallo propio de una imagen; esas imágenes siguen en el outbox para la próxima pasada. */
  failure: AppError | null;
}

/** Sube las imágenes que el servidor pidió (`missingFileIds`) o que quedaron pendientes. */
export async function uploadPendingFiles(transport: SyncTransport): Promise<PendingUploadsResult> {
  const entries = await db.outbox.where("key").startsWith(outboxKey("file", "")).toArray();
  const result: PendingUploadsResult = { uploaded: 0, failure: null };
  for (const entry of entries) {
    const { id } = parseOutboxKey(entry.key);
    const file = await db.files.get(id);
    // Sin bytes locales o más grande que el tope: no hay nada que reintentar.
    if (file && file.data.byteLength <= FILE_MAX_BYTES) {
      try {
        await uploadFile(transport, id, file.mimeType, file.data);
      } catch (error) {
        // Una imagen rechazada no frena las demás ni el resto de la pasada.
        if (!isAppError(error) || PASS_STOPPING_CODES.has(error.code)) throw error;
        console.warn("[trazo] image upload failed", id, error.code);
        result.failure ??= error;
        continue;
      }
      result.uploaded += 1;
    }
    await db.transaction("rw", db.outbox, async () => {
      const current = await db.outbox.get(entry.key);
      if (current?.seq === entry.seq) await db.outbox.delete(entry.key);
    });
  }
  return result;
}

/**
 * Baja las imágenes que usan estos tableros y aún no están en este dispositivo. Una imagen
 * que el otro dispositivo no terminó de subir se reintenta en la próxima pasada.
 */
export async function downloadMissingFiles(transport: SyncTransport, boardIds?: Iterable<BoardId>): Promise<number> {
  const scenes = boardIds ? (await db.scenes.bulkGet([...boardIds])).filter((scene) => scene !== undefined) : await db.scenes.toArray();
  const wanted = new Map<string, Set<BoardId>>();
  for (const scene of scenes) {
    for (const fileId of scene.fileIds) {
      if (!wanted.has(fileId)) wanted.set(fileId, new Set());
      wanted.get(fileId)!.add(scene.boardId);
    }
  }
  if (wanted.size === 0) return 0;
  const stored = new Set(await db.files.where("id").anyOf([...wanted.keys()]).primaryKeys());
  const arrivedFor = new Set<BoardId>();
  let downloaded = 0;
  for (const [fileId, boards] of wanted) {
    if (stored.has(fileId)) continue;
    let file: Awaited<ReturnType<SyncTransport["downloadFile"]>>;
    try {
      file = await transport.downloadFile(fileId);
    } catch (error) {
      // Una imagen rota no debe frenar las demás; la red caída sí corta la pasada.
      if (isAppError(error) && error.code === "network/offline") throw error;
      continue;
    }
    if (!file) continue;
    const now = Date.now();
    await db.files.put({ id: fileId, mimeType: file.mimeType, data: file.data, created: now, lastRetrieved: now });
    downloaded += 1;
    for (const boardId of boards) arrivedFor.add(boardId);
  }
  for (const boardId of arrivedFor) publish({ type: "scene-changed", boardId });
  return downloaded;
}
