// Conexión entre los eventos del DOM y PenInputController. Los listeners van en
// `window` y en fase de captura: corren antes que los de React 19 (en #root) y
// que los nativos del canvas de Excalidraw. "Descartar" es
// stopImmediatePropagation: mientras se edita texto Excalidraw añade su propio
// listener de captura en `window` (index.js:24478), y con stopPropagation se
// ejecutaría igual.
//
// No se intercepta `touchmove`: Excalidraw lo necesita en `document` para
// impedir el zoom de página de iOS (index.js:32988).

import type { TouchPoint, Verdict } from "@/lib/pen/input-policy";
import type { GesturePhase, PenInputController, PenPointer } from "@/lib/pen/pen-input-controller";

/** Canvas interactivo de Excalidraw 0.18.1 (index.js:23352): el único que recibe punteros. */
export const INTERACTIVE_CANVAS = "canvas.excalidraw__canvas.interactive";

interface MaybeElement {
  matches?: (selector: string) => boolean;
}

type PointerLike = Pick<PointerEvent, "pointerId" | "pointerType" | "clientX" | "clientY" | "target">;
type TouchLike = Pick<TouchEvent, "touches" | "changedTouches" | "target">;

export function isInteractiveCanvas(target: EventTarget | null): boolean {
  return (target as MaybeElement | null)?.matches?.(INTERACTIVE_CANVAS) === true;
}

export function toPenPointer(event: PointerLike): PenPointer {
  return {
    pointerId: event.pointerId,
    pointerType: event.pointerType,
    x: event.clientX,
    y: event.clientY,
    onCanvas: isInteractiveCanvas(event.target),
  };
}

/** `touchType` ("stylus" | "direct") solo existe en WebKit; lib.dom no lo declara en Touch. */
export function toTouchPoints(list: ArrayLike<object>): TouchPoint[] {
  return Array.from(list, (touch) => ({ touchType: (touch as TouchPoint).touchType }));
}

/** Safari no informa `pointerType` en `contextmenu` (es un MouseEvent, no un PointerEvent). */
function pointerTypeOf(event: Event): string | undefined {
  return "pointerType" in event ? (event as PointerEvent).pointerType : undefined;
}

function enforce(event: Event, verdict: Verdict, preventDefault: boolean): void {
  if (verdict === "pass") return;
  if (preventDefault && event.cancelable) event.preventDefault();
  event.stopImmediatePropagation();
}

const CAPTURE: AddEventListenerOptions = { capture: true };
/** `passive: false` permite el preventDefault que evita el zoom de página y el doble toque. */
const CAPTURE_ACTIVE: AddEventListenerOptions = { capture: true, passive: false };

type Binding = readonly [type: string, listener: (event: Event) => void, options: AddEventListenerOptions];

/** Registra los listeners en `target` (la ventana) y devuelve cómo quitarlos. */
export function bindPenInput(target: EventTarget, controller: PenInputController): () => void {
  const onPointer = (handle: (pointer: PenPointer) => Verdict) => (event: Event) =>
    enforce(event, handle(toPenPointer(event as PointerEvent)), false);

  const onGesture = (phase: GesturePhase) => (event: Event) =>
    enforce(event, controller.safariGesture(phase), true);

  const bindings: Binding[] = [
    ["pointerdown", onPointer((pointer) => controller.pointerDown(pointer)), CAPTURE],
    ["pointermove", onPointer((pointer) => controller.pointerMove(pointer)), CAPTURE],
    ["pointerup", onPointer((pointer) => controller.pointerUp(pointer)), CAPTURE],
    ["pointercancel", onPointer((pointer) => controller.pointerUp(pointer)), CAPTURE],
    [
      "touchstart",
      (event) => {
        const touch = event as unknown as TouchLike;
        const verdict = controller.touchStart(toTouchPoints(touch.touches), isInteractiveCanvas(touch.target));
        enforce(event, verdict, true);
      },
      CAPTURE_ACTIVE,
    ],
    [
      "touchend",
      (event) => {
        const touch = event as unknown as TouchLike;
        const changed = toTouchPoints(touch.changedTouches);
        const verdict = controller.touchEnd(changed, toTouchPoints(touch.touches), isInteractiveCanvas(touch.target));
        enforce(event, verdict, false);
      },
      CAPTURE,
    ],
    ["gesturestart", onGesture("start"), CAPTURE_ACTIVE],
    ["gesturechange", onGesture("change"), CAPTURE_ACTIVE],
    ["gestureend", onGesture("end"), CAPTURE_ACTIVE],
    [
      "contextmenu",
      (event) => enforce(event, controller.contextMenu(pointerTypeOf(event), isInteractiveCanvas(event.target)), true),
      CAPTURE,
    ],
    // En captura también llega el blur de cada elemento; solo cuenta el de la ventana.
    ["blur", (event) => event.target === target && controller.reset(), CAPTURE],
  ];

  for (const [type, listener, options] of bindings) target.addEventListener(type, listener, options);
  return () => {
    for (const [type, listener, options] of bindings) target.removeEventListener(type, listener, options);
  };
}
