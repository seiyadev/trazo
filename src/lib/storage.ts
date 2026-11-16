/** Browser storage durability (data only lives here: no server). */

export interface StorageInfo {
  /** null when the browser doesn't support the API. */
  persisted: boolean | null;
  usage: number | null;
  quota: number | null;
}

export async function getStorageInfo(): Promise<StorageInfo> {
  const storage = typeof navigator === "undefined" ? undefined : navigator.storage;
  const [persisted, estimate] = await Promise.all([
    storage?.persisted ? storage.persisted().catch(() => null) : Promise.resolve(null),
    storage?.estimate ? storage.estimate().catch(() => null) : Promise.resolve(null),
  ]);
  return { persisted, usage: estimate?.usage ?? null, quota: estimate?.quota ?? null };
}

/**
 * Asks the browser not to evict this origin's data under storage pressure.
 * Chrome grants it to installed/engaged sites; Safari mostly to Home Screen
 * web apps. Never prompts in Safari/Chrome; may prompt in Firefox.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  const storage = typeof navigator === "undefined" ? undefined : navigator.storage;
  if (!storage?.persist) return false;
  try {
    if (await storage.persisted()) return true;
    return await storage.persist();
  } catch {
    return false;
  }
}
