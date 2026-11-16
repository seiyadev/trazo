import { APP_ORIGIN } from "@/lib/constants";
import type { PersistedAppState } from "@/lib/db/types";
import type { BinaryFileData, ExcalidrawElement } from "@/lib/excalidraw/types";

export interface ExcalidrawFileData {
  elements: readonly ExcalidrawElement[];
  appState: PersistedAppState;
  files: BinaryFileData[];
}

/**
 * Standard `.excalidraw` JSON (type "excalidraw", version 2), openable in
 * excalidraw.com. Written without loading Excalidraw so backups work from the
 * dashboard and in tests; Excalidraw's restore() normalizes it on load.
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
    throw new Error("No es un archivo .excalidraw válido");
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
