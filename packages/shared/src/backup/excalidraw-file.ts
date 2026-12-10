/** Campos del appState que un tablero guarda (fondo y cuadrícula). */
export interface SceneAppState {
  viewBackgroundColor?: string;
  gridSize?: number | null;
  gridStep?: number;
  gridModeEnabled?: boolean;
}

/** Imagen incrustada como la escribe Excalidraw (`BinaryFileData`). */
export interface EmbeddedFile {
  id: string;
  mimeType: string;
  dataURL: string;
  created: number;
}

export interface ExcalidrawFileData<E extends { isDeleted?: boolean } = { isDeleted?: boolean }, F = EmbeddedFile> {
  elements: readonly E[];
  appState: SceneAppState;
  files: readonly F[];
}

const DEFAULT_BACKGROUND = "#ffffff";
const DEFAULT_GRID_SIZE = 20;
const DEFAULT_GRID_STEP = 5;

/**
 * JSON `.excalidraw` estándar (type "excalidraw", version 2), que se abre en excalidraw.com.
 * Se escribe sin Excalidraw: lo usan la app (respaldo local) y la API (respaldo del servidor).
 */
export function serializeExcalidrawFile<E extends { isDeleted?: boolean }, F extends { id: string }>(
  { elements, appState, files }: ExcalidrawFileData<E, F>,
  source: string,
): string {
  return JSON.stringify(
    {
      type: "excalidraw",
      version: 2,
      source,
      elements: elements.filter((element) => !element.isDeleted),
      appState: {
        gridSize: appState.gridSize ?? DEFAULT_GRID_SIZE,
        gridStep: appState.gridStep ?? DEFAULT_GRID_STEP,
        gridModeEnabled: appState.gridModeEnabled ?? false,
        viewBackgroundColor: appState.viewBackgroundColor ?? DEFAULT_BACKGROUND,
      },
      files: Object.fromEntries(files.map((file) => [file.id, file])),
    },
    null,
    2,
  );
}

/** `null` si el texto no es un `.excalidraw`. */
export function parseExcalidrawFile<E extends { isDeleted?: boolean }, F>(text: string): ExcalidrawFileData<E, F> | null {
  let data: { type?: string; elements?: E[]; appState?: SceneAppState; files?: Record<string, F> };
  try {
    data = JSON.parse(text) as typeof data;
  } catch {
    return null;
  }
  if (data?.type !== "excalidraw" || !Array.isArray(data.elements)) return null;
  const appState = data.appState ?? {};
  return {
    elements: data.elements.filter((element) => !element.isDeleted),
    appState: {
      viewBackgroundColor: appState.viewBackgroundColor,
      gridSize: appState.gridSize,
      gridStep: appState.gridStep,
      gridModeEnabled: appState.gridModeEnabled,
    },
    files: Object.values(data.files ?? {}),
  };
}
