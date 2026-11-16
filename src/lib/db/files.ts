import { db } from "@/lib/db/schema";
import type { FileRecord } from "@/lib/db/types";

export async function getFileRecords(ids: readonly string[]): Promise<FileRecord[]> {
  if (ids.length === 0) return [];
  const records = await db.files.bulkGet([...ids]);
  return records.filter((record): record is FileRecord => record !== undefined);
}

/** Which of these FileIds are already stored. */
export async function findStoredFileIds(ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const keys = await db.files.where("id").anyOf([...ids]).primaryKeys();
  return new Set(keys);
}

/**
 * Deletes image files that no scene references anymore. Files are content
 * addressed and shared across boards, so this is the only place they leave.
 * Safe while an editor is open: every save re-checks that its referenced
 * files exist and writes back any that are missing.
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
