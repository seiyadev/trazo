import { APP_ORIGIN } from "@/lib/constants";
import { AppError } from "@/lib/errors";
import type { PersistedAppState } from "@/lib/db/types";
import type { BinaryFileData, ExcalidrawElement } from "@/lib/excalidraw/types";

export interface ExcalidrawFileData {
  elements: readonly ExcalidrawElement[];
  appState: PersistedAppState;
  files: BinaryFileData[];
}

/**
 * JSON `.excalidraw` estándar (type "excalidraw", version 2), que se abre en
 * excalidraw.com. Se escribe sin cargar Excalidraw para que los respaldos
 * funcionen desde el dashboard y en tests; el restore() de Excalidraw lo normaliza al cargar.
 */
export function serializeExcalidrawFile({ elements, appState, files }: ExcalidrawFileData): string {
  return JSON.stringify(
    {
      type: "excalidraw",
      version: 2,
      source: APP_ORIGIN,
      elements: elements.filter((element) => !element.isDeleted),
      appState: {
        gridSize: appState.gridSize ?? 20,
        gridStep: appState.gridStep ?? 5,
        gridModeEnabled: appState.gridModeEnabled ?? false,
        viewBackgroundColor: appState.viewBackgroundColor ?? "#ffffff",
      },
      files: Object.fromEntries(files.map((file) => [file.id, file])),
    },
    null,
    2,
  );
}

export function parseExcalidrawFile(text: string): ExcalidrawFileData {
  const data = JSON.parse(text) as {
    type?: string;
    elements?: ExcalidrawElement[];
    appState?: PersistedAppState;
    files?: Record<string, BinaryFileData>;
  };
  if (data?.type !== "excalidraw" || !Array.isArray(data.elements)) {
    throw new AppError("file/invalid-excalidraw");
  }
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
