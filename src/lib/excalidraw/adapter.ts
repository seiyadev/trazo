/**
 * The ONLY runtime import of @excalidraw/excalidraw (pinned to 0.18.1).
 *
 * Everything the app needs from Excalidraw goes through this file, so a future
 * upgrade (next release renames excalidrawAPI → onExcalidrawAPI,
 * exportTo* → exportScene, scrollToContent → setViewport, adds onThemeChange)
 * is contained here. The dashboard loads it with `import()` to keep Excalidraw
 * out of its bundle.
 */
import "@excalidraw/excalidraw/index.css";

import {
  CaptureUpdateAction,
  Excalidraw,
  exportToBlob,
  exportToSvg,
  getNonDeletedElements,
  hashElementsVersion,
  loadSceneOrLibraryFromBlob,
  MainMenu,
  restore,
  restoreLibraryItems,
  useHandleLibrary,
  WelcomeScreen,
} from "@excalidraw/excalidraw";

import { THUMBNAIL_MAX_SIZE } from "@/lib/constants";
import type { DeviceSettings, PersistedAppState, SceneRecord } from "@/lib/db/types";
import type {
  AppState,
  BinaryFileData,
  BinaryFiles,
  ExcalidrawElement,
  ExcalidrawInitialDataState,
  LibraryItems,
} from "@/lib/excalidraw/types";
import { binaryFilesMap, pickPersistedAppState } from "@/lib/excalidraw/scene-utils";

export { CaptureUpdateAction, Excalidraw, MainMenu, useHandleLibrary, WelcomeScreen };

/** Order-sensitive hash of element versions (replaces the deprecated getSceneVersion). */
export function sceneHash(elements: readonly ExcalidrawElement[]): number {
  return hashElementsVersion(elements);
}

export function nonDeletedElements(elements: readonly ExcalidrawElement[]): readonly ExcalidrawElement[] {
  return getNonDeletedElements(elements);
}

interface InitialDataInput {
  scene: SceneRecord;
  files: readonly BinaryFileData[];
  device: DeviceSettings;
  theme: "dark" | "light";
}

/**
 * Stored board → Excalidraw initialData (restore() migrates/repairs old data).
 * The library is not included: useHandleLibrary loads it through its adapter.
 */
export function buildInitialData({ scene, files, device, theme }: InitialDataInput): ExcalidrawInitialDataState {
  const viewport = scene.viewport;
  const appState: Partial<AppState> = {
    ...scene.appState,
    theme,
    // Per-device preference; restore() drops penDetected unless penMode is on.
    penMode: device.penMode,
    penDetected: device.penDetected,
  };
  if (viewport) {
    appState.scrollX = viewport.scrollX;
    appState.scrollY = viewport.scrollY;
    appState.zoom = { value: viewport.zoom as AppState["zoom"]["value"] };
  }

  const restored = restore({ elements: scene.elements, appState }, null, null, {
    refreshDimensions: false,
    repairBindings: true,
  });

  return {
    elements: restored.elements,
    appState: restored.appState,
    files: binaryFilesMap(files),
    // No saved viewport (new/imported board): fit the content.
    scrollToContent: !viewport && restored.elements.length > 0,
  };
}

/** Small PNG for the dashboard, always in light mode (dark UI applies a CSS filter). */
export async function renderThumbnail(
  elements: readonly ExcalidrawElement[],
  appState: PersistedAppState,
  files: BinaryFiles,
): Promise<Blob> {
  return exportToBlob({
    elements: getNonDeletedElements(elements),
    appState: {
      ...appState,
      viewBackgroundColor: appState.viewBackgroundColor ?? "#ffffff",
      exportBackground: true,
      exportWithDarkMode: false,
      exportEmbedScene: false,
    },
    files,
    mimeType: "image/png",
    maxWidthOrHeight: THUMBNAIL_MAX_SIZE,
    exportPadding: 16,
  });
}

export type ImageFormat = "png" | "svg";

/** Full-size PNG/SVG export with the scene embedded (re-importable as a board). */
export async function exportImage(
  format: ImageFormat,
  elements: readonly ExcalidrawElement[],
  appState: PersistedAppState,
  files: BinaryFiles,
): Promise<Blob> {
  const exportAppState = {
    ...appState,
    viewBackgroundColor: appState.viewBackgroundColor ?? "#ffffff",
    exportBackground: true,
    exportWithDarkMode: false,
    exportEmbedScene: true,
    exportScale: 2,
  };
  const visible = getNonDeletedElements(elements);
  if (format === "png") {
    return exportToBlob({ elements: visible, appState: exportAppState, files, mimeType: "image/png" });
  }
  const svg = await exportToSvg({ elements: visible, appState: exportAppState, files });
  return new Blob([svg.outerHTML], { type: "image/svg+xml" });
}

export type ParsedImport =
  | {
      kind: "scene";
      elements: readonly ExcalidrawElement[];
      appState: PersistedAppState;
      files: BinaryFileData[];
      hash: number;
    }
  | { kind: "library"; libraryItems: LibraryItems };

/** .excalidraw / .json / PNG or SVG with an embedded scene / .excalidrawlib. */
export async function parseImport(blob: Blob): Promise<ParsedImport> {
  const result = await loadSceneOrLibraryFromBlob(blob, null, null);
  if (result.type === "application/vnd.excalidrawlib+json") {
    return {
      kind: "library",
      libraryItems: restoreLibraryItems(result.data.libraryItems ?? result.data.library, "unpublished"),
    };
  }
  const elements = getNonDeletedElements(result.data.elements);
  return {
    kind: "scene",
    elements,
    appState: pickPersistedAppState(result.data.appState),
    files: Object.values(result.data.files ?? {}),
    hash: hashElementsVersion(elements),
  };
}

/** Merge imported library items into the current ones (by id, existing wins). */
export function mergeLibraryItems(current: LibraryItems, incoming: LibraryItems): LibraryItems {
  const ids = new Set(current.map((item) => item.id));
  return [...current, ...restoreLibraryItems(incoming, "unpublished").filter((item) => !ids.has(item.id))];
}
