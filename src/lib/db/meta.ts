import { db } from "@/lib/db/schema";
import type { DeviceSettings, MetaKey, MetaValues } from "@/lib/db/types";
import type { LibraryItems } from "@/lib/excalidraw/types";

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

export async function saveLibraryItems(items: LibraryItems): Promise<void> {
  await setMeta("library", items);
}

export async function getLastBackupAt(): Promise<number | null> {
  return (await getMeta("lastBackupAt")) ?? null;
}

export async function setLastBackupAt(at = Date.now()): Promise<void> {
  await setMeta("lastBackupAt", at);
}
