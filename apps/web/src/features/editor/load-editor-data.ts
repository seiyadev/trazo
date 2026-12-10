import { getDeviceSettings } from "@/lib/db/meta";
import { loadBoardScene } from "@/lib/db/scenes";
import { getThumbnailHash } from "@/lib/db/thumbnails";
import type { BoardId, DeviceSettings, PersistedAppState, Viewport } from "@/lib/db/types";
import { buildInitialData, nonDeletedElements, sceneHash } from "@/lib/excalidraw/adapter";
import { pickPersistedAppState, toBinaryFiles } from "@/lib/excalidraw/scene-utils";
import type { ExcalidrawInitialDataState } from "@/lib/excalidraw/types";
import { countFreedraw } from "@/lib/search";

export interface EditorData {
  initialData: ExcalidrawInitialDataState;
  device: DeviceSettings;
  /** Línea base para el controlador de guardado (lo que ya está en la base de datos). */
  baseline: {
    sceneHash: number;
    appState: PersistedAppState;
    viewport: Viewport | null;
    freedrawCount: number;
    thumbnailHash: number | null;
  };
}

export async function loadEditorData(boardId: BoardId, theme: "dark" | "light"): Promise<EditorData | null> {
  const [loaded, device, thumbnailHash] = await Promise.all([
    loadBoardScene(boardId),
    getDeviceSettings(),
    getThumbnailHash(boardId),
  ]);
  if (!loaded) return null;

  const files = await toBinaryFiles(loaded.files);
  const initialData = buildInitialData({ scene: loaded.scene, files, device, theme });
  const elements = nonDeletedElements(initialData.elements ?? []);

  return {
    initialData,
    device,
    baseline: {
      sceneHash: sceneHash(elements),
      // Normalizado por restore() (con valores por defecto completados): el primer onChange coincide con él.
      appState: pickPersistedAppState(initialData.appState ?? {}),
      viewport: loaded.scene.viewport,
      freedrawCount: countFreedraw(elements),
      thumbnailHash,
    },
  };
}
