import { newId } from "@/lib/db/boards";
import { db } from "@/lib/db/schema";
import type { Folder, FolderId } from "@/lib/db/types";

const cleanName = (name: string) => name.replace(/\s+/g, " ").trim().slice(0, 80);

export async function createFolder(name: string): Promise<Folder | null> {
  const clean = cleanName(name);
  if (!clean) return null;
  return db.transaction("rw", db.folders, async () => {
    const last = await db.folders.orderBy("order").last();
    const folder: Folder = { id: newId(), name: clean, order: (last?.order ?? 0) + 1, createdAt: Date.now() };
    await db.folders.add(folder);
    return folder;
  });
}

export async function renameFolder(id: FolderId, name: string): Promise<void> {
  const clean = cleanName(name);
  if (clean) await db.folders.update(id, { name: clean });
}

/** Eliminar una carpeta conserva sus tableros: pasan a "Sin carpeta". */
export async function deleteFolder(id: FolderId): Promise<void> {
  await db.transaction("rw", db.folders, db.boards, async () => {
    await db.boards.where("folderId").equals(id).modify({ folderId: null });
    await db.folders.delete(id);
  });
}

/** Mueve una carpeta un paso hacia arriba (-1) o hacia abajo (+1) en la barra lateral. */
export async function moveFolder(id: FolderId, direction: -1 | 1): Promise<void> {
  await db.transaction("rw", db.folders, async () => {
    const folders = await db.folders.orderBy("order").toArray();
    const index = folders.findIndex((folder) => folder.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= folders.length) return;
    [folders[index], folders[target]] = [folders[target], folders[index]];
    await db.folders.bulkUpdate(folders.map((folder, i) => ({ key: folder.id, changes: { order: i + 1 } })));
  });
}
