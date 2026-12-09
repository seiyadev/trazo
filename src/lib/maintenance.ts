import { purgeExpiredTrash } from "@/lib/db/boards";
import { collectGarbageFiles } from "@/lib/db/files";

let started = false;

/** Una vez por inicio de la app: purga la papelera vencida y elimina imágenes sin referencias. */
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
