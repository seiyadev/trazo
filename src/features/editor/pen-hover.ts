// Eventos del DOM → vista previa del trazo en hover. Nunca descarta eventos:
// solo observa, así que puede registrarse antes que el controlador de entrada y
// ver también los movimientos de dedo que este descarta (que la ocultan).

import { isInteractiveCanvas } from "@/features/editor/pen-events";
import {
  HOVER_PREVIEW_TIMEOUT_MS,
  type HoverContext,
  type HoverPreview,
  hoverPreviewFor,
} from "@/lib/pen/hover-preview";

export interface HoverRenderer {
  show(preview: HoverPreview): void;
  hide(): void;
}

type PointerLike = Pick<PointerEvent, "pointerType" | "buttons" | "clientX" | "clientY" | "target">;

const CAPTURE: AddEventListenerOptions = { capture: true };

/** Registra los listeners en `target` (la ventana) y devuelve cómo quitarlos. */
export function bindPenHover(
  target: EventTarget,
  readContext: () => HoverContext,
  renderer: HoverRenderer,
): () => void {
  let hideTimer: ReturnType<typeof setTimeout> | undefined;

  const cancelTimer = () => {
    clearTimeout(hideTimer);
    hideTimer = undefined;
  };

  const hide = () => {
    cancelTimer();
    renderer.hide();
  };

  const onMove = (event: Event) => {
    const pointer = event as PointerEvent as PointerLike;
    const preview = hoverPreviewFor(
      {
        pointerType: pointer.pointerType,
        buttons: pointer.buttons,
        x: pointer.clientX,
        y: pointer.clientY,
        onCanvas: isInteractiveCanvas(pointer.target),
      },
      readContext(),
    );
    if (!preview) {
      hide();
      return;
    }
    renderer.show(preview);
    cancelTimer();
    hideTimer = setTimeout(hide, HOVER_PREVIEW_TIMEOUT_MS);
  };

  // Al salir del canvas, o del alcance del lápiz, el navegador envía pointerout.
  const onOut = (event: Event) => {
    if (isInteractiveCanvas(event.target)) hide();
  };

  const bindings: Array<readonly [string, (event: Event) => void]> = [
    ["pointermove", onMove],
    ["pointerdown", hide],
    ["pointerout", onOut],
    ["blur", hide],
  ];

  for (const [type, listener] of bindings) target.addEventListener(type, listener, CAPTURE);
  return () => {
    hide();
    for (const [type, listener] of bindings) target.removeEventListener(type, listener, CAPTURE);
  };
}
