import { getMeta, loadLibraryItems, setMeta } from "@/lib/db/meta";
import { db } from "@/lib/db/schema";
import type { OutboxRecord, SyncMeta } from "@/lib/db/types";
import { outboxKey } from "@/lib/sync/local-writes";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Una lápida confirmada se guarda este tiempo: un dispositivo más atrasado ya hizo un reset. */
export const TOMBSTONE_RETENTION_MS = 30 * DAY_MS;

export type SyncPreparation = "ready" | "different-user";

export async function getSyncMeta(): Promise<SyncMeta | undefined> {
  return getMeta("sync");
}

export async function updateSyncMeta(patch: Partial<SyncMeta>): Promise<void> {
  await db.transaction("rw", db.meta, async () => {
    const current = await getMeta("sync");
    if (current) await setMeta("sync", { ...current, ...patch });
  });
}

/** Algo local que valga la pena proteger antes de mezclarlo con otra cuenta. */
async function hasLocalData(): Promise<boolean> {
  const [boards, folders, tags, library] = await Promise.all([
    db.boards.count(),
    db.folders.count(),
    db.tags.count(),
    loadLibraryItems(),
  ]);
  return boards + folders + tags + library.length > 0;
}

/**
 * Antes de sincronizar con `userId`. La primera vez en este dispositivo (o tras cerrar sesión)
 * todo lo local entra al outbox y el pull arranca de cero: los merges son idempotentes.
 * Si este dispositivo sincronizaba con otra cuenta y tiene datos, decide el usuario.
 */
export async function prepareSync(userId: string): Promise<SyncPreparation> {
  const owner = await getMeta("syncOwner");
  if (owner && owner !== userId && (await hasLocalData())) return "different-user";
  const sync = await getMeta("sync");
  if (sync?.userId === userId) return "ready";
  await startFresh(userId);
  return "ready";
}

/** Sincronización desde cero con esta cuenta: estado limpio y todo lo local en el outbox. */
export async function startFresh(userId: string, epoch: string | null = null): Promise<void> {
  await db.transaction("rw", [db.meta, db.outbox, db.syncShadow, db.tombstones, db.boards, db.folders, db.tags, db.scenes], async () => {
    await setMeta("syncOwner", userId);
    await setMeta("sync", { userId, epoch, cursor: 0, lastPushAt: null, lastPullAt: null });
    await db.syncShadow.clear();
    await db.tombstones.toCollection().modify({ ackedAt: null });
    await enqueueEverything();
  });
}

async function enqueueEverything(): Promise<void> {
  const now = Date.now();
  const keys: string[] = [];
  for (const id of await db.boards.toCollection().primaryKeys()) keys.push(outboxKey("board", id));
  for (const scene of await db.scenes.toArray()) {
    const hasTombstones = (await db.tombstones.where("boardId").equals(scene.boardId).count()) > 0;
    if (scene.elements.length || hasTombstones) keys.push(outboxKey("scene", scene.boardId));
  }
  for (const id of await db.folders.toCollection().primaryKeys()) keys.push(outboxKey("folder", id));
  for (const id of await db.tags.toCollection().primaryKeys()) keys.push(outboxKey("tag", id));
  for (const item of await loadLibraryItems()) keys.push(outboxKey("library", item.id));
  const existing = new Map((await db.outbox.bulkGet(keys)).flatMap((row) => (row ? [[row.key, row]] : [])));
  const rows: OutboxRecord[] = keys.map((key) => ({ key, seq: (existing.get(key)?.seq ?? 0) + 1, changedAt: now }));
  await db.outbox.bulkPut(rows);
}

/** Cerrar sesión: se olvida el estado del sync; los tableros locales se quedan. */
export async function resetSyncState(): Promise<void> {
  await db.transaction("rw", [db.meta, db.outbox, db.syncShadow], async () => {
    await db.meta.delete("sync");
    await db.outbox.clear();
    await db.syncShadow.clear();
  });
}

/** "Empezar de cero" con otra cuenta: borra todo lo local (el usuario ya pudo descargar un respaldo). */
export async function wipeLocalData(): Promise<void> {
  await db.transaction(
    "rw",
    [db.boards, db.scenes, db.files, db.thumbnails, db.folders, db.tags, db.tombstones, db.outbox, db.syncShadow, db.meta],
    async () => {
      await Promise.all(
        [db.boards, db.scenes, db.files, db.thumbnails, db.folders, db.tags, db.tombstones, db.outbox, db.syncShadow].map(
          (table) => table.clear(),
        ),
      );
      await db.meta.bulkDelete(["library", "sync", "syncOwner", "pendingPurges"]);
    },
  );
}

/** Las lápidas confirmadas vencen; sin sync nunca se confirman, así que vencen por antigüedad. */
export async function pruneTombstones(now = Date.now()): Promise<number> {
  const cutoff = now - TOMBSTONE_RETENTION_MS;
  const synced = (await getMeta("syncOwner")) !== undefined;
  return db.tombstones
    .filter((record) => (record.ackedAt !== null ? record.ackedAt < cutoff : !synced && record.deletedAt < cutoff))
    .delete();
}
