import { purgeExpiredTrash } from "@/lib/db/boards";
import { collectGarbageFiles } from "@/lib/db/files";

let started = false;

/** Once per app start: purge expired trash, drop unreferenced images. */
export async function runStartupMaintenance(): Promise<void> {
  if (started) return;
  started = true;
  try {
    await purgeExpiredTrash();
    await collectGarbageFiles();
  } catch (error) {
    console.warn("[trazo] maintenance failed", error);
  }
}
