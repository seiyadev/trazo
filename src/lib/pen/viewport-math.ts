// Matemática pura del viewport de Excalidraw. Replica viewportCoordsToSceneCoords
// y getNormalizedZoom de 0.18.1 (chunk-4FTI6OG3.js:1318 y :12128): no se
// exportan, y src/lib/pen no puede importar Excalidraw.

/** Límites de zoom de Excalidraw 0.18.1 (chunk-4FTI6OG3.js:291-292). */
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 30;

/** Excalidraw redondea el zoom a 6 decimales antes de acotarlo. */
const ZOOM_DECIMALS = 6;

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface ViewportValue {
  readonly scrollX: number;
  readonly scrollY: number;
  readonly zoom: number;
}

/** Posición del canvas dentro de la ventana (appState.offsetLeft/offsetTop). */
export interface CanvasOffset {
  readonly offsetLeft: number;
  readonly offsetTop: number;
}

export type CanvasViewport = ViewportValue & CanvasOffset;

export function normalizeZoom(zoom: number): number {
  const factor = 10 ** ZOOM_DECIMALS;
  const rounded = Math.round((zoom + Number.EPSILON) * factor) / factor;
  return Math.min(Math.max(rounded, MIN_ZOOM), MAX_ZOOM);
}

export function screenToScene(screen: Point, viewport: CanvasViewport): Point {
  return {
    x: (screen.x - viewport.offsetLeft) / viewport.zoom - viewport.scrollX,
    y: (screen.y - viewport.offsetTop) / viewport.zoom - viewport.scrollY,
  };
}

/** Viewport que deja el punto de escena `scene` justo debajo del punto de pantalla `screen`. */
export function pinSceneToScreen(scene: Point, screen: Point, zoom: number, offset: CanvasOffset): ViewportValue {
  return {
    scrollX: (screen.x - offset.offsetLeft) / zoom - scene.x,
    scrollY: (screen.y - offset.offsetTop) / zoom - scene.y,
    zoom,
  };
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
