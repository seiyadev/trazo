import {
  mergeBoards,
  mergeFolders,
  mergeTags,
  type PullResponse,
  sameRecord,
  type Stamp,
  type SyncBoard,
  type SyncFolder,
  type SyncLibraryItem,
  type SyncTag,
} from "@trazo/shared";

import { deleteBoardLocally, purgeTables } from "@/lib/db/boards";
import { getMeta, loadLibraryItems, setMeta } from "@/lib/db/meta";
import { mergeElementsIntoScene } from "@/lib/db/scenes";
import { db } from "@/lib/db/schema";
import type { BoardId, PersistedAppState } from "@/lib/db/types";
import { samePersistedAppState } from "@/lib/excalidraw/scene-utils";
import { buildSearchText } from "@/lib/search";
import { publish } from "@/lib/sync/channel";
import { enqueue, observeStamps, outboxKey } from "@/lib/sync/local-writes";
import { raiseShadowFor } from "@/lib/sync/push";
import { boardToSync, folderToSync, syncedBoardFields, syncToFolder, syncToLibraryItem, syncToTag, tagToSync } from "@/lib/sync/records";

export interface ApplyResult {
  /** Tableros cuyo contenido o fondo cambió (para el editor abierto y las descargas). */
  changedBoards: Set<BoardId>;
  libraryChanged: boolean;
  purged: BoardId[];
}

const BOARD_LOCK_PREFIX = "trazo:board:";

/** Tableros abiertos en algún editor (dueños del Web Lock del tablero en cualquier pestaña). */
export async function openBoardIds(): Promise<Set<BoardId>> {
  if (typeof navigator === "undefined" || !("locks" in navigator)) return new Set();
  const { held = [] } = await navigator.locks.query();
  return new Set(
    held.flatMap((lock) => (lock.name?.startsWith(BOARD_LOCK_PREFIX) ? [lock.name.slice(BOARD_LOCK_PREFIX.length)] : [])),
  );
}

/** Un borrado local pendiente de subir gana sobre lo que llega (evita que reaparezca un momento). */
async function pendingDeletion(kind: "board" | "folder" | "tag" | "library", id: string): Promise<boolean> {
  return (await db.outbox.get(outboxKey(kind, id)))?.deleted === true;
}

async function applyFolder(remote: SyncFolder): Promise<void> {
  if (await pendingDeletion("folder", remote.id)) return;
  const local = await db.folders.get(remote.id);
  if (remote.deleted) {
    if (!local) return;
    await db.folders.delete(remote.id);
    // El servidor ya movió sus tableros (llegan con su propio sello); aquí solo se evita un hueco.
    await db.boards.where("folderId").equals(remote.id).modify({ folderId: null });
    return;
  }
  if (!local) {
    await db.folders.add(syncToFolder(remote));
    return;
  }
  const merged = mergeFolders(folderToSync(local), remote);
  if (!sameRecord(merged, folderToSync(local))) await db.folders.put(syncToFolder(merged));
}

async function applyTag(remote: SyncTag): Promise<void> {
  if (await pendingDeletion("tag", remote.id)) return;
  const local = await db.tags.get(remote.id);
  if (remote.deleted) {
    if (!local) return;
    await db.tags.delete(remote.id);
    await db.boards
      .where("tagIds")
      .equals(remote.id)
      .modify((board) => {
        board.tagIds = board.tagIds.filter((id) => id !== remote.id);
      });
    return;
  }
  if (!local) {
    await db.tags.add(syncToTag(remote));
    return;
  }
  const merged = mergeTags(tagToSync(local), remote);
  if (!sameRecord(merged, tagToSync(local))) await db.tags.put(syncToTag(merged));
}

/** Campo por campo, nunca `put`: los campos locales (`openedAt`, miniatura) se conservan. */
async function applyBoard(remote: SyncBoard, result: ApplyResult): Promise<void> {
  if (await pendingDeletion("board", remote.id)) return;
  const local = await db.boards.get(remote.id);
  if (!local) {
    await db.boards.add({
      ...syncedBoardFields(remote),
      id: remote.id,
      openedAt: 0,
      searchText: buildSearchText(remote.title, []),
      sceneHash: 0,
      thumbnailHash: null,
      freedrawCount: 0,
    });
    await db.scenes.add({ boardId: remote.id, elements: [], appState: remote.appState as PersistedAppState, viewport: null, fileIds: [] });
    return;
  }
  const scene = await db.scenes.get(remote.id);
  const appState = (scene?.appState ?? {}) as PersistedAppState;
  const before = boardToSync(local, appState);
  const merged = mergeBoards(before, remote);
  if (sameRecord(merged, before)) return;
  await db.boards.update(remote.id, {
    ...syncedBoardFields(merged),
    searchText: buildSearchText(merged.title, scene?.elements ?? []),
  });
  const nextAppState = merged.appState as PersistedAppState;
  if (scene && !samePersistedAppState(appState, nextAppState)) {
    await db.scenes.update(remote.id, { appState: nextAppState });
    result.changedBoards.add(remote.id);
  }
}

async function applyLibrary(items: readonly SyncLibraryItem[]): Promise<boolean> {
  if (items.length === 0) return false;
  const current = await loadLibraryItems();
  const byId = new Map(current.map((item) => [item.id, item]));
  let changed = false;
  for (const remote of items) {
    if (remote.deleted) changed = byId.delete(remote.id) || changed;
    else if (!byId.has(remote.id) && !(await pendingDeletion("library", remote.id))) {
      byId.set(remote.id, syncToLibraryItem(remote));
      changed = true;
    }
  }
  if (changed) await setMeta("library", [...byId.values()]);
  return changed;
}

function stampsIn(page: PullResponse): Stamp[] {
  return [...page.boards, ...page.folders, ...page.tags].flatMap((record) => Object.values(record.clocks) as Stamp[]);
}

/**
 * Aplica una página de pull en una sola transacción y mueve el cursor. Los tableros abiertos en
 * un editor no se borran aquí: quedan pendientes hasta que el editor se cierre.
 */
export async function applyPullPage(page: PullResponse, openBoards: ReadonlySet<BoardId>): Promise<ApplyResult> {
  const result: ApplyResult = { changedBoards: new Set(), libraryChanged: false, purged: [] };
  await db.transaction("rw", [...purgeTables(), db.folders, db.tags], async () => {
    await observeStamps(stampsIn(page));
    for (const folder of page.folders) await applyFolder(folder);
    for (const tag of page.tags) await applyTag(tag);
    for (const board of page.boards) await applyBoard(board, result);

    for (const [boardId, elements] of Object.entries(page.elements)) {
      const board = await db.boards.get(boardId);
      if (!board) continue;
      await raiseShadowFor(boardId, elements);
      const merge = await mergeElementsIntoScene(board, elements, { fromServer: true });
      if (merge.changed) result.changedBoards.add(boardId);
      // Lo de este dispositivo es más nuevo que lo del servidor: hay que subirlo.
      if (merge.lost) await enqueue("scene", boardId);
    }

    result.libraryChanged = await applyLibrary(page.library);

    const pending = new Set(await getMeta("pendingPurges"));
    const purgeNow = page.purged.filter((id) => !openBoards.has(id));
    for (const id of page.purged) if (openBoards.has(id)) pending.add(id);
    if (purgeNow.length) await deleteBoardLocally(purgeNow);
    await setMeta("pendingPurges", [...pending]);
    result.purged = page.purged;

    const sync = await getMeta("sync");
    if (sync) await setMeta("sync", { ...sync, epoch: page.epoch, cursor: page.rev, lastPullAt: Date.now() });
  });

  for (const boardId of result.changedBoards) publish({ type: "scene-changed", boardId });
  for (const boardId of result.purged) publish({ type: "board-purged", boardId });
  if (result.libraryChanged) publish({ type: "library-changed" });
  return result;
}

/** Borra los tableros eliminados en otro dispositivo cuyo editor ya se cerró. */
export async function processPendingPurges(openBoards: ReadonlySet<BoardId>): Promise<number> {
  return db.transaction("rw", purgeTables(), async () => {
    const pending = (await getMeta("pendingPurges")) ?? [];
    const ready = pending.filter((id) => !openBoards.has(id));
    if (ready.length === 0) return 0;
    await deleteBoardLocally(ready);
    await setMeta(
      "pendingPurges",
      pending.filter((id) => openBoards.has(id)),
    );
    return ready.length;
  });
}
