// Decisiones puras sobre eventos táctiles en modo lápiz: dejarlos pasar a
// Excalidraw o descartarlos. Un dedo nunca debe llegar al canvas en modo lápiz.

export type Verdict = "pass" | "swallow";
export type PointerKind = "pen" | "finger";

/** Subconjunto de Touch. `touchType` solo existe en WebKit (iPad); lib.dom no lo declara. */
export interface TouchPoint {
  readonly touchType?: string;
}

/** Punteros que el controlador tiene registrados en este momento. */
export interface PointerCounts {
  readonly fingers: number;
  readonly pens: number;
}

const STYLUS_TOUCH_TYPE = "stylus";

/**
 * ¿Todos los toques vienen del lápiz? Con `touchType` (iPad) se responde
 * directamente. Sin él (Android) se usan los conteos: `pointerdown` llega antes
 * que `touchstart`, así que el lápiz ya está registrado cuando llega su toque.
 */
export function allStylus(touches: readonly TouchPoint[], counts: PointerCounts): boolean {
  const typed = touches.length > 0 && touches.every((touch) => touch.touchType !== undefined);
  if (typed) return touches.every((touch) => touch.touchType === STYLUS_TOUCH_TYPE);
  return counts.fingers === 0 && counts.pens > 0;
}

/**
 * El `touchstart` del canvas dispara el doble toque → texto de Excalidraw y,
 * con dos toques, limpia la selección: solo pasa si todos los toques son del lápiz.
 */
export function touchStartVerdict(touches: readonly TouchPoint[], counts: PointerCounts): Verdict {
  return allStylus(touches, counts) ? "pass" : "swallow";
}

/**
 * El `touchend` de Excalidraw restaura la selección anterior si quedan toques
 * (deshace lo que el lápiz acaba de seleccionar): solo pasa cuando termina el
 * lápiz y no queda ningún dedo.
 */
export function touchEndVerdict(
  changed: readonly TouchPoint[],
  remaining: readonly TouchPoint[],
  counts: PointerCounts,
  lastEnded: PointerKind | null,
): Verdict {
  const all = [...changed, ...remaining];
  const typed = all.length > 0 && all.every((touch) => touch.touchType !== undefined);
  if (typed) return all.every((touch) => touch.touchType === STYLUS_TOUCH_TYPE) ? "pass" : "swallow";
  return counts.fingers === 0 && lastEnded === "pen" ? "pass" : "swallow";
}

/**
 * Pulsación larga con el dedo (menú contextual nativo en Android). El botón
 * lateral del lápiz y el clic derecho siguen abriendo el menú de Excalidraw.
 * Safari no informa `pointerType` en `contextmenu`: se deduce de los conteos.
 */
export function contextMenuVerdict(pointerType: string | undefined, counts: PointerCounts): Verdict {
  if (pointerType === "touch") return "swallow";
  if (pointerType) return "pass";
  return counts.fingers > 0 && counts.pens === 0 ? "swallow" : "pass";
}
