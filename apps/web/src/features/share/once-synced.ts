import { syncNow } from "@/features/account/use-device-sync";
import { AppError } from "@/lib/errors";
import { waitForSync } from "@/lib/sync/sync-store";

/** Cuánto esperar a que un tablero recién creado suba antes de rendirse. */
const SYNC_WAIT_MS = 15_000;

/**
 * El servidor solo comparte tableros que ya tiene (enlace o sala): si aún no llegó, espera una
 * pasada del sync y reintenta una vez.
 */
export async function onceSynced<T>(task: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();
  syncNow();
  try {
    return await task();
  } catch (error) {
    if (!(error instanceof AppError && error.code === "share/board-not-synced")) throw error;
    await waitForSync(startedAt, SYNC_WAIT_MS);
    return task();
  }
}
