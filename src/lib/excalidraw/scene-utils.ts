/**
 * Pure helpers around Excalidraw data. Types only — no runtime import of the
 * package, so they run in tests and in the dashboard bundle.
 */
import { blobToDataURL, dataURLToBlob } from "@/lib/blob";
import type { FileRecord, PersistedAppState, Viewport } from "@/lib/db/types";
import type { AppState, BinaryFileData, BinaryFiles, FileId } from "@/lib/excalidraw/types";

/** The appState keys that belong to a board (everything else is UI/session state). */
export function pickPersistedAppState(appState: Partial<AppState>): PersistedAppState {
  const picked: PersistedAppState = {};
  if (appState.viewBackgroundColor !== undefined) picked.viewBackgroundColor = appState.viewBackgroundColor;
  if (appState.gridSize !== undefined) picked.gridSize = appState.gridSize;
  if (appState.gridStep !== undefined) picked.gridStep = appState.gridStep;
  if (appState.gridModeEnabled !== undefined) picked.gridModeEnabled = appState.gridModeEnabled;
  return picked;
}

export function samePersistedAppState(a: PersistedAppState, b: PersistedAppState): boolean {
  return (
    a.viewBackgroundColor === b.viewBackgroundColor &&
    a.gridSize === b.gridSize &&
    a.gridStep === b.gridStep &&
    a.gridModeEnabled === b.gridModeEnabled
  );
}

export function viewportOf(appState: Pick<AppState, "scrollX" | "scrollY" | "zoom">): Viewport {
  return { scrollX: appState.scrollX, scrollY: appState.scrollY, zoom: appState.zoom.value };
}

export function sameViewport(a: Viewport | null, b: Viewport | null): boolean {
  if (!a || !b) return a === b;
  return a.scrollX === b.scrollX && a.scrollY === b.scrollY && a.zoom === b.zoom;
}

/** Stored bytes → Excalidraw BinaryFileData (dataURL). */
export async function toBinaryFiles(records: readonly FileRecord[]): Promise<BinaryFileData[]> {
  return Promise.all(
    records.map(async (record) => ({
      id: record.id as FileId,
      mimeType: record.mimeType as BinaryFileData["mimeType"],
      dataURL: (await blobToDataURL(new Blob([record.data], { type: record.mimeType }))) as BinaryFileData["dataURL"],
      created: record.created,
      lastRetrieved: record.lastRetrieved,
    })),
  );
}

/** Excalidraw BinaryFiles (dataURL) → bytes to store, for the given ids. */
export async function toFileRecords(files: BinaryFiles, ids: readonly string[]): Promise<FileRecord[]> {
  const now = Date.now();
  const records: FileRecord[] = [];
  for (const id of ids) {
    const file = files[id];
    if (!file) continue; // Image still loading or failed: retried on the next save.
    records.push({
      id,
      mimeType: file.mimeType,
      data: await (await dataURLToBlob(file.dataURL)).arrayBuffer(),
      created: file.created ?? now,
      lastRetrieved: now,
    });
  }
  return records;
}

export function binaryFilesMap(files: readonly BinaryFileData[]): BinaryFiles {
  return Object.fromEntries(files.map((file) => [file.id, file]));
}
