import { db } from "@/lib/db/schema";
import type { FileRecord } from "@/lib/db/types";

export async function getFileRecords(ids: readonly string[]): Promise<FileRecord[]> {
  if (ids.length === 0) return [];
  const records = await db.files.bulkGet([...ids]);
  return records.filter((record): record is FileRecord => record !== undefined);
}

/** Cuáles de estos FileIds ya están almacenados. */
export async function findStoredFileIds(ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const keys = await db.files.where("id").anyOf([...ids]).primaryKeys();
  return new Set(keys);
}

/**
 * Elimina los archivos de imagen que ya no referencia ninguna escena. Los archivos
 * se direccionan por contenido y se comparten entre tableros, así que este es el
 * único lugar donde se eliminan. Es seguro con un editor abierto: cada guardado
 * vuelve a comprobar que sus archivos referenciados existan y reescribe los que falten.
 */
export async function collectGarbageFiles(): Promise<number> {
  return db.transaction("rw", db.files, db.scenes, async () => {
    const referenced = new Set<string>();
    await db.scenes.each((scene) => {
      for (const id of scene.fileIds) referenced.add(id);
    });
    const stored = await db.files.toCollection().primaryKeys();
    const orphans = stored.filter((id) => !referenced.has(id));
    await db.files.bulkDelete(orphans);
    return orphans.length;
  });
}
