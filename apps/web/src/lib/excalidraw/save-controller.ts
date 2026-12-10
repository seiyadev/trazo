import { FREEDRAW_WARN_THRESHOLD, SAVE_DEBOUNCE_MS, THUMBNAIL_DELAY_MS } from "@/lib/constants";
import { saveBoardScene, saveViewport } from "@/lib/db/scenes";
import { clearThumbnail, putThumbnail, type ThumbnailImages } from "@/lib/db/thumbnails";
import type { BoardId, PersistedAppState, Viewport } from "@/lib/db/types";
import {
  pickPersistedAppState,
  samePersistedAppState,
  sameViewport,
  toFileRecords,
  viewportOf,
} from "@/lib/excalidraw/scene-utils";
import type { AppState, BinaryFiles, ExcalidrawElement } from "@/lib/excalidraw/types";

export type SaveStatus = "saved" | "pending" | "saving" | "error";

export interface SaveControllerDeps {
  boardId: BoardId;
  /** Funciones del adapter (inyectadas para poder probar el controlador sin Excalidraw). */
  hash: (elements: readonly ExcalidrawElement[]) => number;
  nonDeleted: (elements: readonly ExcalidrawElement[]) => readonly ExcalidrawElement[];
  renderThumbnail: (
    elements: readonly ExcalidrawElement[],
    appState: PersistedAppState,
    files: BinaryFiles,
  ) => Promise<ThumbnailImages>;
  /** Lo que se cargó, para que el primer onChange (mismo contenido) no guarde. */
  initial: {
    sceneHash: number;
    appState: PersistedAppState;
    viewport: Viewport | null;
    freedrawCount: number;
    thumbnailHash: number | null;
  };
  onStatus?: (status: SaveStatus) => void;
  /** Se invoca cuando la cantidad de trazos a mano alzada supera FREEDRAW_WARN_THRESHOLD hacia arriba. */
  onFreedrawWarning?: (count: number) => void;
  debounceMs?: number;
  thumbnailDelayMs?: number;
}

type ChangeAppState = Pick<
  AppState,
  "scrollX" | "scrollY" | "zoom" | "viewBackgroundColor" | "gridSize" | "gridStep" | "gridModeEnabled"
>;

interface Snapshot {
  elements: readonly ExcalidrawElement[];
  /** Borrados que Excalidraw aún conserva: el guardado los vuelve lápidas para el sync. */
  deleted?: readonly ExcalidrawElement[];
  appState: PersistedAppState;
  files: BinaryFiles;
  hash: number;
}

/**
 * Autoguardado con debounce para un tablero montado (patrón del LocalData de
 * excalidraw.com: debounce de 300 ms, flush cuando la pestaña se oculta o cambia la ruta).
 * Los guardados se serializan; siempre prevalece el snapshot más reciente.
 */
export class SaveController {
  private readonly deps: SaveControllerDeps;
  private savedHash: number;
  private savedAppState: PersistedAppState;
  private savedViewport: Viewport | null;
  private freedrawCount: number;
  private thumbnailHash: number | null;

  private latest: Snapshot | null = null;
  /** Último contenido conocido en la base de datos (fuente de las miniaturas). */
  private lastSaved: Snapshot | null = null;
  private viewport: Viewport | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private thumbTimer: ReturnType<typeof setTimeout> | null = null;
  private chain: Promise<void> = Promise.resolve();
  private status: SaveStatus = "saved";
  private disposed = false;

  constructor(deps: SaveControllerDeps) {
    this.deps = deps;
    this.savedHash = deps.initial.sceneHash;
    this.savedAppState = deps.initial.appState;
    this.savedViewport = deps.initial.viewport;
    this.viewport = deps.initial.viewport;
    this.freedrawCount = deps.initial.freedrawCount;
    this.thumbnailHash = deps.initial.thumbnailHash;
  }

  getStatus(): SaveStatus {
    return this.status;
  }

  /** Conectar al onChange de Excalidraw. Barato cuando no cambió nada persistible. */
  handleChange(elements: readonly ExcalidrawElement[], appState: ChangeAppState, files: BinaryFiles) {
    if (this.disposed) return;
    this.viewport = viewportOf(appState);
    const visible = this.deps.nonDeleted(elements);
    const hash = this.deps.hash(visible);
    const persisted = pickPersistedAppState(appState);
    if (!this.lastSaved && !this.latest && hash === this.savedHash) {
      // El primer onChange tras el montaje = el contenido cargado. Los tableros sin una
      // miniatura actualizada (importados, restaurados desde un respaldo) la reciben ahora.
      this.lastSaved = { elements: visible, appState: persisted, files, hash };
      if (this.thumbnailHash !== hash) this.scheduleThumbnail(this.lastSaved);
    }
    const pendingHash = this.latest?.hash ?? this.savedHash;
    const pendingAppState = this.latest?.appState ?? this.savedAppState;
    if (hash === pendingHash && samePersistedAppState(persisted, pendingAppState)) {
      // Solo se movió el viewport: se escribe en el flush, no en cada desplazamiento.
      // (Puede que las imágenes hayan terminado de cargar: se conserva el mapa de archivos más reciente.)
      if (this.latest) this.latest.files = files;
      return;
    }
    const deleted = elements.filter((element) => element.isDeleted);
    this.latest = { elements: visible, deleted, appState: persisted, files, hash };
    this.setStatus("pending");
    this.clearSaveTimer();
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.enqueueSave();
    }, this.deps.debounceMs ?? SAVE_DEBOUNCE_MS);
  }

  /**
   * Guarda de inmediato (escena pendiente + viewport). Con `final`, también actualiza la miniatura.
   * Tras un error reintenta la escena que no se guardó ("Reintentar", ocultar la pestaña, salir).
   */
  async flush({ final = false }: { final?: boolean } = {}): Promise<void> {
    if (this.saveTimer || (this.status === "error" && this.latest)) {
      this.clearSaveTimer();
      void this.enqueueSave();
    }
    this.chain = this.chain.then(() => this.saveViewportIfChanged());
    await this.chain;
    if (final) {
      this.clearThumbTimer();
      await this.renderThumbnailIfStale();
    }
  }

  /** Hace flush de todo y se detiene. Los cambios posteriores se ignoran. */
  async dispose(): Promise<void> {
    if (this.disposed) return;
    await this.flush({ final: true });
    this.disposed = true;
    this.clearSaveTimer();
    this.clearThumbTimer();
  }

  private enqueueSave(): Promise<void> {
    this.chain = this.chain.then(() => this.save());
    return this.chain;
  }

  private async save(): Promise<void> {
    const snapshot = this.latest;
    if (!snapshot) return;
    if (snapshot.hash === this.savedHash && samePersistedAppState(snapshot.appState, this.savedAppState)) {
      this.latest = null;
      this.setStatus("saved");
      return;
    }
    this.setStatus("saving");
    try {
      const result = await saveBoardScene({
        boardId: this.deps.boardId,
        elements: snapshot.elements,
        deleted: snapshot.deleted,
        appState: snapshot.appState,
        sceneHash: snapshot.hash,
        viewport: this.viewport,
        resolveFiles: (ids) => toFileRecords(snapshot.files, ids),
      });
      this.savedHash = snapshot.hash;
      this.savedAppState = snapshot.appState;
      this.savedViewport = this.viewport;
      const pending = this.latest;
      if (pending && pending.hash === snapshot.hash && samePersistedAppState(pending.appState, snapshot.appState)) {
        this.latest = null;
      }
      this.setStatus(this.latest ? "pending" : "saved");

      const previous = this.freedrawCount;
      this.freedrawCount = result.freedrawCount;
      if (previous < FREEDRAW_WARN_THRESHOLD && result.freedrawCount >= FREEDRAW_WARN_THRESHOLD) {
        this.deps.onFreedrawWarning?.(result.freedrawCount);
      }
      this.scheduleThumbnail(snapshot);
    } catch (error) {
      console.error("[trazo] save failed", error);
      this.setStatus("error");
      // Se conserva `latest`: el siguiente cambio o flush reintenta.
    }
  }

  private async saveViewportIfChanged(): Promise<void> {
    if (!this.viewport || sameViewport(this.viewport, this.savedViewport)) return;
    try {
      await saveViewport(this.deps.boardId, this.viewport);
      this.savedViewport = this.viewport;
    } catch (error) {
      console.error("[trazo] viewport save failed", error);
    }
  }

  private scheduleThumbnail(snapshot: Snapshot) {
    this.lastSaved = snapshot;
    this.clearThumbTimer();
    this.thumbTimer = setTimeout(() => {
      this.thumbTimer = null;
      void this.renderThumbnailIfStale();
    }, this.deps.thumbnailDelayMs ?? THUMBNAIL_DELAY_MS);
  }

  private async renderThumbnailIfStale(): Promise<void> {
    const snapshot = this.lastSaved;
    if (!snapshot || snapshot.hash === this.thumbnailHash) return;
    try {
      if (snapshot.elements.length === 0) {
        await clearThumbnail(this.deps.boardId, snapshot.hash);
      } else {
        const images = await this.deps.renderThumbnail(snapshot.elements, snapshot.appState, snapshot.files);
        await putThumbnail(this.deps.boardId, images, snapshot.hash, snapshot.appState.viewBackgroundColor);
      }
      this.thumbnailHash = snapshot.hash;
    } catch (error) {
      // Una miniatura faltante es solo estética: el dashboard muestra un marcador de posición.
      console.warn("[trazo] thumbnail failed", error);
    }
  }

  private setStatus(status: SaveStatus) {
    if (this.status === status) return;
    this.status = status;
    this.deps.onStatus?.(status);
  }

  private clearSaveTimer() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
  }

  private clearThumbTimer() {
    if (this.thumbTimer) clearTimeout(this.thumbTimer);
    this.thumbTimer = null;
  }
}
