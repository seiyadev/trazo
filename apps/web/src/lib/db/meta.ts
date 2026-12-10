import { db } from "@/lib/db/schema";
import type { DeviceSettings, MetaKey, MetaValues } from "@/lib/db/types";
import type { LibraryItems } from "@/lib/excalidraw/types";
import { enqueue, syncTables } from "@/lib/sync/local-writes";
import { libraryItemToSync } from "@/lib/sync/records";

export async function getMeta<K extends MetaKey>(key: K): Promise<MetaValues[K] | undefined> {
  const record = await db.meta.get(key);
  return record?.value as MetaValues[K] | undefined;
}

export async function setMeta<K extends MetaKey>(key: K, value: MetaValues[K]): Promise<void> {
  await db.meta.put({ key, value });
}

export const DEFAULT_DEVICE_SETTINGS: DeviceSettings = {
  penMode: false,
  penDetected: false,
  oneFingerPan: true,
  penHoverPreview: true,
};

/** Mezcla con los valores por defecto: los campos nuevos no necesitan migración. */
export async function getDeviceSettings(): Promise<DeviceSettings> {
  return { ...DEFAULT_DEVICE_SETTINGS, ...(await getMeta("settings")) };
}

export async function updateDeviceSettings(patch: Partial<DeviceSettings>): Promise<void> {
  await db.transaction("rw", db.meta, async () => {
    const current = await getDeviceSettings();
    await setMeta("settings", { ...current, ...patch });
  });
}

/** La biblioteca de formas de Excalidraw es global (compartida por todos los tableros). */
export async function loadLibraryItems(): Promise<LibraryItems> {
  return (await getMeta("library")) ?? [];
}

/** Reemplaza la biblioteca y deja en el outbox cada elemento agregado o quitado. */
export async function saveLibraryItems(items: LibraryItems): Promise<void> {
  await db.transaction("rw", syncTables(), async () => {
    const current = await loadLibraryItems();
    await writeLibrary(current, items);
  });
}

async function writeLibrary(current: LibraryItems, next: LibraryItems): Promise<void> {
  const before = new Map(current.map((item) => [item.id, item]));
  const after = new Set(next.map((item) => item.id));
  await setMeta("library", next);
  for (const item of next) if (!before.has(item.id)) await enqueue("library", item.id);
  for (const item of current) {
    if (!after.has(item.id)) await enqueue("library", item.id, { deleted: true, snapshot: libraryItemToSync(item, true) });
  }
}

/**
 * Guardado del editor como merge a tres bandas contra lo que ese editor cargó: solo se quita
 * lo que el editor quitó. Un editor con la biblioteca vieja no borra lo que llegó por sync.
 * Devuelve la biblioteca guardada.
 */
export async function saveLibraryFromEditor(loadedIds: ReadonlySet<string>, editorItems: LibraryItems): Promise<LibraryItems> {
  return db.transaction("rw", syncTables(), async () => {
    const stored = await loadLibraryItems();
    const editorIds = new Set(editorItems.map((item) => item.id));
    const removed = new Set([...loadedIds].filter((id) => !editorIds.has(id)));
    const kept = stored.filter((item) => !removed.has(item.id) && !editorIds.has(item.id));
    const next = [...editorItems, ...kept];
    await writeLibrary(stored, next);
    return next;
  });
}

export async function getLastBackupAt(): Promise<number | null> {
  return (await getMeta("lastBackupAt")) ?? null;
}

export async function setLastBackupAt(at = Date.now()): Promise<void> {
  await setMeta("lastBackupAt", at);
}
