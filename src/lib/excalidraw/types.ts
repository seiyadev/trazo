/**
 * Type-only re-exports of Excalidraw types. Together with adapter.ts, this is
 * the only file allowed to import from `@excalidraw/excalidraw` (ESLint rule),
 * so an upstream upgrade only touches these two files.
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
  ExcalidrawImperativeAPI,
  ExcalidrawInitialDataState,
  ExcalidrawProps,
  LibraryItems,
  ToolType,
  UIAppState,
} from "@excalidraw/excalidraw/types";
