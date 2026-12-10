import {
  parseExcalidrawFile as parseFile,
  serializeExcalidrawFile as serializeFile,
} from "@trazo/shared";

import { APP_ORIGIN } from "@/lib/constants";
import { AppError } from "@/lib/errors";
import type { PersistedAppState } from "@/lib/db/types";
import type { BinaryFileData, ExcalidrawElement } from "@/lib/excalidraw/types";

export interface ExcalidrawFileData {
  elements: readonly ExcalidrawElement[];
  appState: PersistedAppState;
  files: BinaryFileData[];
}

/** `.excalidraw` estándar (el formato vive en @trazo/shared: el servidor escribe el mismo). */
export function serializeExcalidrawFile(data: ExcalidrawFileData): string {
  return serializeFile(data, APP_ORIGIN);
}

export function parseExcalidrawFile(text: string): ExcalidrawFileData {
  const data = parseFile<ExcalidrawElement, BinaryFileData>(text);
  if (!data) throw new AppError("file/invalid-excalidraw");
  return {
    elements: data.elements,
    appState: data.appState as PersistedAppState,
    files: [...data.files],
  };
}
