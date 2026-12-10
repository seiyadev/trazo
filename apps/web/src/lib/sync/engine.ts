import { pruneTombstones, startFresh, getSyncMeta, updateSyncMeta } from "@/lib/sync/state";
import { downloadMissingFiles, uploadPendingFiles } from "@/lib/sync/files";
import { applyPullPage, openBoardIds, processPendingPurges } from "@/lib/sync/pull";
import { pushPending } from "@/lib/sync/push";
import type { SyncTransport } from "@/lib/sync/transport";
import type { BoardId } from "@/lib/db/types";

/** Una resincronización completa por pasada como máximo (evita un bucle si el servidor se reinicia en medio). */
const MAX_RESETS = 1;

export interface SyncRunResult {
  pulledPages: number;
  changedBoards: number;
}

/**
 * Último push antes de ocultarse o cerrar: solo subir (sin pull ni imágenes). Un servidor con otro
 * epoch se deja para la siguiente pasada completa.
 */
export async function pushBeforeHide(transport: SyncTransport): Promise<void> {
  const sync = await getSyncMeta();
  if (!sync) return;
  const serverEpoch = await pushPending(transport, sync.epoch, { final: true });
  if (serverEpoch && (!sync.epoch || serverEpoch === sync.epoch)) await updateSyncMeta({ lastPushAt: Date.now() });
}

/**
 * Una pasada completa: subir lo pendiente, bajar lo nuevo, mover imágenes y limpiar. El push
 * va primero: un borrado local pendiente se sube antes de que un pull pueda revivirlo.
 */
export async function runSync(transport: SyncTransport, { scanAllFiles = false } = {}): Promise<SyncRunResult> {
  const result: SyncRunResult = { pulledPages: 0, changedBoards: 0 };
  const touched = new Set<BoardId>();
  let resets = 0;

  for (;;) {
    const sync = await getSyncMeta();
    if (!sync) return result;
    const serverEpoch = await pushPending(transport, sync.epoch);
    if (sync.epoch && serverEpoch && serverEpoch !== sync.epoch && resets < MAX_RESETS) {
      resets += 1;
      await startFresh(sync.userId, serverEpoch);
      continue;
    }
    if (serverEpoch) await updateSyncMeta({ lastPushAt: Date.now() });

    let cursor = sync.cursor;
    let epoch = sync.epoch;
    let reset = false;
    for (;;) {
      const page = await transport.pull({ epoch, since: cursor });
      result.pulledPages += 1;
      if (page.reset && resets < MAX_RESETS) {
        // Servidor restaurado: todo lo local vuelve a subir y se baja todo (los merges son idempotentes).
        resets += 1;
        await startFresh(sync.userId, page.epoch);
        reset = true;
        break;
      }
      const applied = await applyPullPage(page, await openBoardIds());
      for (const id of applied.changedBoards) touched.add(id);
      cursor = page.rev;
      epoch = page.epoch;
      if (!page.more) break;
    }
    if (!reset) break;
  }

  const uploads = await uploadPendingFiles(transport);
  await downloadMissingFiles(transport, scanAllFiles ? undefined : touched);
  await processPendingPurges(await openBoardIds());
  await pruneTombstones();
  // Una imagen que no subió no deshace lo demás, pero la pasada no cuenta como completa.
  if (uploads.failure) throw uploads.failure;
  result.changedBoards = touched.size;
  return result;
}
