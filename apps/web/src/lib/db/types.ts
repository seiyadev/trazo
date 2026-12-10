import type { BoardField, ClockState, FolderField, Stamp, SyncElement, TagField } from "@trazo/shared";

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
  /** Sello HLC de la última escritura de cada campo que se sincroniza (`deletedAt` = `trashedAt`). */
  clocks: BoardClocks;
}

export type BoardClocks = Record<BoardField, Stamp>;
export type FolderClocks = Record<FolderField, Stamp>;
export type TagClocks = Record<TagField, Stamp>;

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
  /** PNG para el tema claro. */
  data: ArrayBuffer;
  /** PNG para el tema oscuro, como lo pinta Excalidraw: oscurece el lienzo sin invertir las imágenes. */
  darkData: ArrayBuffer;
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
  /** `position` en el protocolo es `order`. */
  clocks: FolderClocks;
}

export interface Tag {
  id: TagId;
  name: string;
  /** Clave de paleta (con tema) o `#rrggbb` personalizado. */
  color: LabelColorValue;
  createdAt: number;
  clocks: TagClocks;
}

/**
 * Elemento borrado: la escena guarda solo los visibles, así que los borrados viven aquí con
 * su versión real para que el sync los propague y un dispositivo atrasado no los reviva.
 */
export interface TombstoneRecord {
  boardId: BoardId;
  id: string;
  element: SyncElement;
  deletedAt: number;
  /** Cuándo el servidor la confirmó (null = pendiente). Se poda 30 días después. */
  ackedAt: number | null;
}

export type OutboxKind = "board" | "scene" | "folder" | "tag" | "library" | "file";

/**
 * Algo cambió y hay que subirlo. Una fila por entidad (`<kind>:<id>`); `seq` crece en cada
 * escritura para saber si cambió mientras el push estaba en vuelo.
 */
export interface OutboxRecord {
  key: string;
  seq: number;
  changedAt: number;
  /** La entidad ya no existe localmente: subir su borrado. */
  deleted?: boolean;
  /** Para un tablero borrado definitivamente: el sello de papelera que vio este dispositivo. */
  trashedClock?: Stamp;
  /** Para carpetas y etiquetas borradas: su último estado, que viaja como lápida. */
  snapshot?: unknown;
}

/** Lo que el servidor confirmó de cada elemento de un tablero: decide qué elementos subir. */
export interface SyncShadowRecord {
  boardId: BoardId;
  elements: Record<string, [version: number, versionNonce: number]>;
}

export interface SyncMeta {
  userId: string;
  epoch: string | null;
  /** Último `rev` aplicado por pull. */
  cursor: number;
  lastPushAt: number | null;
  lastPullAt: number | null;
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
  /** Identidad de este navegador en los sellos HLC. */
  device: { id: string };
  clock: ClockState;
  /** Presente solo con sesión y sync activo. */
  sync: SyncMeta;
  /** Usuario con el que este dispositivo sincronizó por última vez (sobrevive al cerrar sesión). */
  syncOwner: string;
  /** Tableros borrados en otro dispositivo mientras estaban abiertos aquí. */
  pendingPurges: BoardId[];
}

export type MetaKey = keyof MetaValues;

export interface MetaRecord<K extends MetaKey = MetaKey> {
  key: K;
  value: MetaValues[K];
}
