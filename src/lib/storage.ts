/** Durabilidad del almacenamiento del navegador (los datos solo viven aquí: no hay servidor). */

export interface StorageInfo {
  /** null cuando el navegador no soporta la API. */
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
 * Pide al navegador que no desaloje los datos de este origen bajo presión de almacenamiento.
 * Chrome lo concede a sitios instalados/con uso frecuente; Safari sobre todo a web apps
 * de la pantalla de inicio. Nunca muestra aviso en Safari/Chrome; puede mostrarlo en Firefox.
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
