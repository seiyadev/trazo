/**
 * Re-exportaciones solo de tipos de Excalidraw. Junto con adapter.ts, es el
 * único archivo con permiso para importar de `@excalidraw/excalidraw` (regla de
 * ESLint), así que una actualización upstream solo toca estos dos archivos.
 */
export type {
  ExcalidrawElement,
  ExcalidrawFreeDrawElement,
  ExcalidrawImageElement,
  ExcalidrawTextElement,
  FileId,
  NonDeletedExcalidrawElement,
  OrderedExcalidrawElement,
} from "@excalidraw/excalidraw/element/types";

export type {
  AppState,
  BinaryFileData,
  BinaryFiles,
  Collaborator,
  ExcalidrawImperativeAPI,
  ExcalidrawInitialDataState,
  ExcalidrawProps,
  LibraryItems,
  SocketId,
  ToolType,
  UIAppState,
} from "@excalidraw/excalidraw/types";

export type { UserIdleState } from "@excalidraw/excalidraw/constants";
