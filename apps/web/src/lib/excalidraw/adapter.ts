/**
 * La ÚNICA importación en runtime de @excalidraw/excalidraw (fijado en 0.18.1).
 *
 * Todo lo que la app necesita de Excalidraw pasa por este archivo, de modo que una
 * futura actualización (la próxima versión renombra excalidrawAPI → onExcalidrawAPI,
 * exportTo* → exportScene, scrollToContent → setViewport, y agrega onThemeChange)
 * queda contenida aquí. El dashboard lo carga con `import()` para mantener Excalidraw
 * fuera de su bundle.
 */
import "@excalidraw/excalidraw/index.css";

import {
  CaptureUpdateAction,
  Excalidraw,
  exportToBlob,
  exportToCanvas,
  exportToSvg,
  getNonDeletedElements,
  getVisibleSceneBounds,
  hashElementsVersion,
  loadSceneOrLibraryFromBlob,
  MainMenu,
  newElementWith,
  reconcileElements,
  restore,
  restoreLibraryItems,
  useHandleLibrary,
  WelcomeScreen,
  zoomToFitBounds,
} from "@excalidraw/excalidraw";
import type { ViewportBounds } from "@trazo/shared";

import { THUMBNAIL_MAX_SIZE } from "@/lib/constants";
import type { ThumbnailImages } from "@/lib/db/thumbnails";
import type { DeviceSettings, PersistedAppState, SceneRecord } from "@/lib/db/types";
import type {
  AppState,
  BinaryFileData,
  BinaryFiles,
  ExcalidrawElement,
  ExcalidrawInitialDataState,
  LibraryItems,
  OrderedExcalidrawElement,
} from "@/lib/excalidraw/types";
import { DARK_CANVAS_MATRIX } from "@/lib/excalidraw/color-matrix";
import { canvasToPng, filterCanvas, preinvertImages } from "@/lib/excalidraw/dark-thumbnail";
import { binaryFilesMap, pickPersistedAppState } from "@/lib/excalidraw/scene-utils";
import { collectFileIds } from "@/lib/search";

export { CaptureUpdateAction, Excalidraw, MainMenu, useHandleLibrary, WelcomeScreen };

/** Hash sensible al orden de las versiones de los elementos (reemplaza al obsoleto getSceneVersion). */
export function sceneHash(elements: readonly ExcalidrawElement[]): number {
  return hashElementsVersion(elements);
}

type RemoteElements = Parameters<typeof reconcileElements>[1];

/** Lo que se ve del lienzo, en coordenadas de la escena (lo que reciben quienes siguen esta vista). */
export function visibleBounds(appState: AppState): ViewportBounds {
  const [x1, y1, x2, y2] = getVisibleSceneBounds(appState);
  return [x1, y1, x2, y2];
}

/** Scroll y zoom con los que `bounds` cabe completo en este lienzo (seguir la vista de otro). */
export function viewportForBounds(bounds: ViewportBounds, appState: AppState): Pick<AppState, "scrollX" | "scrollY" | "zoom"> {
  const { scrollX, scrollY, zoom } = zoomToFitBounds({ bounds, appState, fitToViewport: true, viewportZoomFactor: 1 }).appState;
  return { scrollX, scrollY, zoom };
}

/**
 * Combina la escena del editor con lo que llegó por sync usando la regla de Excalidraw
 * (respeta el elemento que el usuario está editando y reordena por índice fraccionario).
 */
export function reconcileWithRemote(
  local: readonly OrderedExcalidrawElement[],
  remote: readonly ExcalidrawElement[],
  appState: AppState,
): OrderedExcalidrawElement[] {
  return reconcileElements(local, remote as RemoteElements, appState);
}

export function nonDeletedElements(elements: readonly ExcalidrawElement[]): readonly ExcalidrawElement[] {
  return getNonDeletedElements(elements);
}

/** Copia de la escena con esos elementos borrados (versión nueva, como un borrado del usuario). */
export function markDeleted(elements: readonly ExcalidrawElement[], ids: ReadonlySet<string>): ExcalidrawElement[] {
  return elements.map((element) => (ids.has(element.id) ? newElementWith(element, { isDeleted: true }) : element));
}

interface InitialDataInput {
  scene: SceneRecord;
  files: readonly BinaryFileData[];
  device: DeviceSettings;
  theme: "dark" | "light";
}

/**
 * Tablero guardado → initialData de Excalidraw (restore() migra/repara datos antiguos).
 * La biblioteca no se incluye: useHandleLibrary la carga mediante su adapter.
 */
export function buildInitialData({ scene, files, device, theme }: InitialDataInput): ExcalidrawInitialDataState {
  const viewport = scene.viewport;
  const appState: Partial<AppState> = {
    ...scene.appState,
    theme,
    // Preferencia por dispositivo. restore() descarta penDetected salvo que penMode esté activo
    // (aquí y otra vez al montar, index.js:25262): BoardEditor lo repone con reconcilePenFlags.
    penMode: device.penMode,
    penDetected: device.penDetected,
  };
  if (viewport) {
    appState.scrollX = viewport.scrollX;
    appState.scrollY = viewport.scrollY;
    appState.zoom = { value: viewport.zoom as AppState["zoom"]["value"] };
  }

  const restored = restore({ elements: scene.elements, appState }, null, null, RESTORE_OPTIONS);

  return {
    elements: restored.elements,
    appState: restored.appState,
    files: binaryFilesMap(files),
    // Sin viewport guardado (tablero nuevo/importado): ajusta al contenido.
    scrollToContent: !viewport && restored.elements.length > 0,
  };
}

const RESTORE_OPTIONS = { refreshDimensions: false, repairBindings: true } as const;

/** Elementos que llegan del servidor (tablero compartido o sala) → elementos válidos para el editor. */
export function restoreRemoteElements(elements: readonly unknown[]): ExcalidrawElement[] {
  return restore({ elements: elements as ExcalidrawElement[] }, null, null, RESTORE_OPTIONS).elements;
}

/** Escena de otro (tablero compartido, sala) → initialData, con la vista ajustada al contenido. */
export function buildRemoteInitialData(
  elements: readonly unknown[],
  appState: Record<string, unknown>,
  theme: "dark" | "light",
): ExcalidrawInitialDataState {
  const restored = restore(
    { elements: elements as ExcalidrawElement[], appState: { ...pickPersistedAppState(appState as Partial<AppState>), theme } },
    null,
    null,
    RESTORE_OPTIONS,
  );
  return { elements: restored.elements, appState: restored.appState, scrollToContent: restored.elements.length > 0 };
}

/**
 * PNG pequeños para el dashboard, uno por tema. El oscuro se pinta como en el editor: el lienzo
 * se oscurece pero las imágenes conservan sus colores (un filtro CSS sobre el PNG claro las invertiría).
 */
export async function renderThumbnail(
  elements: readonly ExcalidrawElement[],
  appState: PersistedAppState,
  files: BinaryFiles,
): Promise<ThumbnailImages> {
  const visible = getNonDeletedElements(elements);
  const render = (sceneFiles: BinaryFiles) =>
    exportToCanvas({
      elements: visible,
      appState: {
        ...appState,
        viewBackgroundColor: appState.viewBackgroundColor ?? "#ffffff",
        exportBackground: true,
        exportWithDarkMode: false,
        exportEmbedScene: false,
      },
      files: sceneFiles,
      maxWidthOrHeight: THUMBNAIL_MAX_SIZE,
      exportPadding: 16,
    });
  // Uno tras otro: dos lienzos a la vez pesan en un iPad.
  const light = await canvasToPng(await render(files));
  const dark = await render({ ...files, ...(await preinvertImages(files, collectFileIds(visible))) });
  filterCanvas(dark, DARK_CANVAS_MATRIX);
  return { light, dark: await canvasToPng(dark) };
}

export type ImageFormat = "png" | "svg";

/** Exportación PNG/SVG a tamaño completo con la escena incrustada (reimportable como tablero). */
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

/** .excalidraw / .json / PNG o SVG con escena incrustada / .excalidrawlib. */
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

/** Fusiona los elementos de biblioteca importados con los actuales (por id; prevalece el existente). */
export function mergeLibraryItems(current: LibraryItems, incoming: LibraryItems): LibraryItems {
  const ids = new Set(current.map((item) => item.id));
  return [...current, ...restoreLibraryItems(incoming, "unpublished").filter((item) => !ids.has(item.id))];
}
