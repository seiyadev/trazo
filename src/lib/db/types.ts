import type { AppState, ExcalidrawElement, LibraryItems } from "@/lib/excalidraw/types";
import type { LabelColorValue } from "@/lib/labels/colors";

export type BoardId = string;
export type FolderId = string;
export type TagId = string;

/**
 * Board metadata only. The dashboard lists these rows without ever loading
 * scenes, files or thumbnails (separate tables).
 *
 * IndexedDB cannot index booleans or `null`: favorites and trash use nullable
 * timestamps, and other filters run in memory (personal scale).
 */
export interface Board {
  id: BoardId;
  title: string;
  folderId: FolderId | null;
  tagIds: TagId[];
  favoritedAt: number | null;
  createdAt: number;
  /** Last content change (scene saved). Metadata edits do not bump it. */
  updatedAt: number;
  openedAt: number;
  deletedAt: number | null;
  /** Normalized title + text inside the board, for search. */
  searchText: string;
  /** Excalidraw `hashElementsVersion` of the saved elements (0 = never saved). */
  sceneHash: number;
  /** sceneHash the current thumbnail matches (null = none). Stale when ≠ sceneHash. */
  thumbnailHash: number | null;
  freedrawCount: number;
}

/** The slice of Excalidraw's appState that belongs to a board. */
export type PersistedAppState = Partial<
  Pick<AppState, "viewBackgroundColor" | "gridSize" | "gridStep" | "gridModeEnabled">
>;

export interface Viewport {
  scrollX: number;
  scrollY: number;
  zoom: number;
}

export interface SceneRecord {
  boardId: BoardId;
  /** Non-deleted elements only (same as excalidraw.com's local save). */
  elements: readonly ExcalidrawElement[];
  appState: PersistedAppState;
  viewport: Viewport | null;
  /** Image files referenced by `elements` (for GC and loading). */
  fileIds: string[];
}

/**
 * Image binaries, keyed by Excalidraw's FileId (a hash of the content, so the
 * same image used in several boards is stored once). Raw bytes as an
 * ArrayBuffer: not a base64 dataURL (+33% size on every autosave), and not a
 * Blob (WebKit can't store Blobs in IndexedDB in Private Browsing).
 */
export interface FileRecord {
  id: string;
  mimeType: string;
  data: ArrayBuffer;
  created: number;
  lastRetrieved: number;
}

export interface ThumbnailRecord {
  boardId: BoardId;
  /** PNG bytes. */
  data: ArrayBuffer;
  mimeType: string;
  /** Canvas background, to fill the card around the image (letterboxing). */
  background: string;
  /** sceneHash the thumbnail was rendered from. */
  sceneHash: number;
  updatedAt: number;
}

export interface Folder {
  id: FolderId;
  name: string;
  order: number;
  createdAt: number;
}

export interface Tag {
  id: TagId;
  name: string;
  /** Palette key (themed) or custom `#rrggbb`. */
  color: LabelColorValue;
  createdAt: number;
}

/** Per-device preferences (not per board). */
export interface DeviceSettings {
  penMode: boolean;
  penDetected: boolean;
}

export interface MetaValues {
  settings: DeviceSettings;
  library: LibraryItems;
  lastBackupAt: number;
}

export type MetaKey = keyof MetaValues;

export interface MetaRecord<K extends MetaKey = MetaKey> {
  key: K;
  value: MetaValues[K];
}
