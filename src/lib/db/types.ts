import type { AppState, ExcalidrawElement, LibraryItems } from "@/lib/excalidraw/types";
import type { LabelColorValue } from "@/lib/labels/colors";

export type BoardId = string;
export type FolderId = string;
export type TagId = string;

/**
 * Solo metadatos del tablero. El dashboard lista estas filas sin cargar nunca
 * escenas, archivos ni miniaturas (tablas separadas).
 *
 * IndexedDB no puede indexar booleanos ni `null`: favoritos y papelera usan
 * timestamps nullables, y los demás filtros se ejecutan en memoria (escala personal).
 */
export interface Board {
  id: BoardId;
  title: string;
  folderId: FolderId | null;
  tagIds: TagId[];
  favoritedAt: number | null;
  createdAt: number;
  /** Último cambio de contenido (escena guardada). Editar metadatos no lo modifica. */
  updatedAt: number;
  openedAt: number;
  deletedAt: number | null;
  /** Título normalizado + texto dentro del tablero, para búsqueda. */
  searchText: string;
  /** `hashElementsVersion` de Excalidraw de los elementos guardados (0 = nunca guardado). */
  sceneHash: number;
  /** sceneHash al que corresponde la miniatura actual (null = ninguna). Desactualizada si ≠ sceneHash. */
  thumbnailHash: number | null;
  freedrawCount: number;
}

/** La porción del appState de Excalidraw que pertenece a un tablero. */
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
  /** Solo elementos no eliminados (igual que el guardado local de excalidraw.com). */
  elements: readonly ExcalidrawElement[];
  appState: PersistedAppState;
  viewport: Viewport | null;
  /** Archivos de imagen referenciados por `elements` (para GC y carga). */
  fileIds: string[];
}

/**
 * Binarios de imagen, con clave FileId de Excalidraw (un hash del contenido, de
 * modo que la misma imagen usada en varios tableros se guarda una sola vez).
 * Bytes crudos como ArrayBuffer: no un dataURL base64 (+33% de tamaño en cada
 * autosave) ni un Blob (WebKit no puede guardar Blobs en IndexedDB en
 * navegación privada).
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
  /** Bytes PNG. */
  data: ArrayBuffer;
  mimeType: string;
  /** Fondo del canvas, para rellenar la tarjeta alrededor de la imagen (letterboxing). */
  background: string;
  /** sceneHash a partir del cual se renderizó la miniatura. */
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
  /** Clave de paleta (con tema) o `#rrggbb` personalizado. */
  color: LabelColorValue;
  createdAt: number;
}

/** Preferencias por dispositivo (no por tablero). */
export interface DeviceSettings {
  penMode: boolean;
  penDetected: boolean;
  /** En modo lápiz, un dedo desplaza el lienzo (dos dedos siempre hacen zoom). */
  oneFingerPan: boolean;
  /** Círculo con el tamaño del trazo bajo el lápiz cuando se acerca sin tocar. */
  penHoverPreview: boolean;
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
