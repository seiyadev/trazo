import { FOLDER_FIELDS } from "@trazo/shared";

import { newId, writeBoardFields } from "@/lib/db/boards";
import { db } from "@/lib/db/schema";
import type { Folder, FolderId } from "@/lib/db/types";
import { enqueue, stampFields, syncTables } from "@/lib/sync/local-writes";
import { folderToSync } from "@/lib/sync/records";

const cleanName = (name: string) => name.replace(/\s+/g, " ").trim().slice(0, 80);

export async function createFolder(name: string): Promise<Folder | null> {
  const clean = cleanName(name);
  if (!clean) return null;
  return db.transaction("rw", [db.folders, ...syncTables()], async () => {
    const last = await db.folders.orderBy("order").last();
    const folder: Folder = {
      id: newId(),
      name: clean,
      order: (last?.order ?? 0) + 1,
      createdAt: Date.now(),
      clocks: await stampFields(FOLDER_FIELDS),
    };
    await db.folders.add(folder);
    await enqueue("folder", folder.id);
    return folder;
  });
}

export async function renameFolder(id: FolderId, name: string): Promise<void> {
  const clean = cleanName(name);
  if (!clean) return;
  await db.transaction("rw", [db.folders, ...syncTables()], async () => {
    const folder = await db.folders.get(id);
    if (!folder) return;
    const stamps = await stampFields(["name"] as const);
    await db.folders.update(id, { name: clean, clocks: { ...folder.clocks, ...stamps } });
    await enqueue("folder", id);
  });
}

/** Eliminar una carpeta conserva sus tableros: pasan a "Sin carpeta". */
export async function deleteFolder(id: FolderId): Promise<void> {
  await db.transaction("rw", [db.folders, db.boards, ...syncTables()], async () => {
    const folder = await db.folders.get(id);
    for (const board of await db.boards.where("folderId").equals(id).toArray()) {
      await writeBoardFields(board, ["folderId"], { folderId: null });
    }
    await db.folders.delete(id);
    // La fila ya no existe: su último estado viaja como lápida (borrar gana sobre editar).
    if (folder) await enqueue("folder", id, { deleted: true, snapshot: folderToSync(folder, true) });
  });
}

/** Mueve una carpeta un paso hacia arriba (-1) o hacia abajo (+1) en la barra lateral. */
export async function moveFolder(id: FolderId, direction: -1 | 1): Promise<void> {
  await db.transaction("rw", [db.folders, ...syncTables()], async () => {
    const folders = await db.folders.orderBy("order").toArray();
    const index = folders.findIndex((folder) => folder.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= folders.length) return;
    [folders[index], folders[target]] = [folders[target], folders[index]];
    const stamps = await stampFields(["position"] as const);
    for (const [i, folder] of folders.entries()) {
      if (folder.order === i + 1) continue;
      await db.folders.update(folder.id, { order: i + 1, clocks: { ...folder.clocks, ...stamps } });
      await enqueue("folder", folder.id);
    }
  });
}
