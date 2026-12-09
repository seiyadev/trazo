// Gesto de navegación con dedos en modo lápiz: un dedo desplaza y dos hacen
// zoom. El gesto queda anclado al punto de escena que había bajo los dedos al
// empezar, y en cada movimiento se recalcula el viewport desde ese ancla, así
// no se acumula deriva y el contenido sigue bajo los dedos aunque el zoom
// llegue a su límite.

import {
  type CanvasOffset,
  type CanvasViewport,
  distance,
  midpoint,
  normalizeZoom,
  pinSceneToScreen,
  type Point,
  screenToScene,
  type ViewportValue,
} from "@/lib/pen/viewport-math";

export type FingerGesture =
  | { readonly kind: "idle" }
  | { readonly kind: "pan"; readonly pointerId: number; readonly anchor: Point; readonly zoom: number }
  | {
      readonly kind: "pinch";
      readonly pointerIds: readonly [number, number];
      readonly anchor: Point;
      readonly startZoom: number;
      readonly startDistance: number;
    };

export const IDLE_GESTURE: FingerGesture = { kind: "idle" };

export interface GestureOptions {
  readonly oneFingerPan: boolean;
}

/** Inicia el gesto con los dedos actuales; con 3 o más se usan los 2 primeros en tocar. */
export function beginGesture(
  fingers: ReadonlyMap<number, Point>,
  viewport: CanvasViewport,
  options: GestureOptions,
): FingerGesture {
  const [first, second] = fingers.entries();

  if (first && second) {
    const [idA, a] = first;
    const [idB, b] = second;
    return {
      kind: "pinch",
      pointerIds: [idA, idB],
      anchor: screenToScene(midpoint(a, b), viewport),
      startZoom: viewport.zoom,
      startDistance: distance(a, b),
    };
  }

  if (first && options.oneFingerPan) {
    const [pointerId, point] = first;
    return { kind: "pan", pointerId, anchor: screenToScene(point, viewport), zoom: viewport.zoom };
  }

  return IDLE_GESTURE;
}

/** Viewport al que lleva el gesto con los dedos en su posición actual, o null si no aplica. */
export function gestureTarget(
  gesture: FingerGesture,
  fingers: ReadonlyMap<number, Point>,
  offset: CanvasOffset,
): ViewportValue | null {
  switch (gesture.kind) {
    case "idle":
      return null;

    case "pan": {
      const point = fingers.get(gesture.pointerId);
      return point ? pinSceneToScreen(gesture.anchor, point, gesture.zoom, offset) : null;
    }

    case "pinch": {
      const a = fingers.get(gesture.pointerIds[0]);
      const b = fingers.get(gesture.pointerIds[1]);
      if (!a || !b) return null;

      // Con distancia inicial 0 (dos dedos en el mismo punto) no hay escala posible.
      const scale = gesture.startDistance > 0 ? distance(a, b) / gesture.startDistance : 1;
      const zoom = normalizeZoom(gesture.startZoom * scale);
      return pinSceneToScreen(gesture.anchor, midpoint(a, b), zoom, offset);
    }
  }
}
