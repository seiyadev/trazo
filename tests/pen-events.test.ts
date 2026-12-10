import { describe, expect, it, vi } from "vitest";

import {
  bindPenInput,
  INTERACTIVE_CANVAS,
  isInteractiveCanvas,
  toPenPointer,
  toTouchPoints,
} from "@/features/editor/pen-events";
import { PenInputController } from "@/lib/pen/pen-input-controller";

/** En Node no hay DOM: un EventTarget que se presenta como el canvas interactivo. */
class FakeCanvas extends EventTarget {
  matches(selector: string) {
    return selector === INTERACTIVE_CANVAS;
  }
}

function controller() {
  return new PenInputController({
    isActive: () => true,
    oneFingerPan: () => true,
    readViewport: () => ({ scrollX: 0, scrollY: 0, zoom: 1, offsetLeft: 0, offsetTop: 0 }),
    applyViewport: vi.fn(),
    requestFrame: () => () => {},
    onFingerDown: vi.fn(),
  });
}

function pointerEvent(type: string, pointerType: string, pointerId: number) {
  return Object.assign(new Event(type, { cancelable: true }), { pointerType, pointerId, clientX: 10, clientY: 20 });
}

function touchEvent(type: string, touchType: string) {
  return Object.assign(new Event(type, { cancelable: true }), { touches: [{ touchType }], changedTouches: [] });
}

/** Une el binding y un listener posterior que representa a Excalidraw. */
function setup() {
  const canvas = new FakeCanvas();
  const pen = controller();
  const unbind = bindPenInput(canvas, pen);
  const excalidraw = vi.fn();
  for (const type of ["pointerdown", "touchstart", "contextmenu", "gesturestart"]) {
    canvas.addEventListener(type, excalidraw, { capture: true });
  }
  return { canvas, pen, unbind, excalidraw };
}

describe("pen-events", () => {
  it("recognizes only the interactive canvas", () => {
    expect(isInteractiveCanvas(null)).toBe(false);
    expect(isInteractiveCanvas(new EventTarget())).toBe(false);
    expect(isInteractiveCanvas(new FakeCanvas())).toBe(true);
  });

  it("maps pointer events and touches", () => {
    const canvas = new FakeCanvas();
    const pointer = toPenPointer({ pointerId: 3, pointerType: "pen", clientX: 5, clientY: 6, target: canvas });

    expect(pointer).toEqual({ pointerId: 3, pointerType: "pen", x: 5, y: 6, onCanvas: true });
    expect(toTouchPoints([{ touchType: "stylus" }, {}])).toEqual([{ touchType: "stylus" }, { touchType: undefined }]);
  });

  it("swallows a finger before Excalidraw sees it, and lets the pen through", () => {
    const { canvas, excalidraw } = setup();

    canvas.dispatchEvent(pointerEvent("pointerdown", "touch", 11));
    expect(excalidraw).not.toHaveBeenCalled();

    canvas.dispatchEvent(pointerEvent("pointerdown", "pen", 1));
    expect(excalidraw).toHaveBeenCalledOnce();
  });

  it("prevents the default action of swallowed touchstart, contextmenu and Safari gestures", () => {
    const { canvas, excalidraw } = setup();

    const touch = touchEvent("touchstart", "direct");
    canvas.dispatchEvent(touch);
    expect(touch.defaultPrevented).toBe(true);

    canvas.dispatchEvent(pointerEvent("pointerdown", "touch", 11));
    const menu = pointerEvent("contextmenu", "touch", 11);
    canvas.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);

    const gesture = new Event("gesturestart", { cancelable: true });
    canvas.dispatchEvent(gesture);
    expect(gesture.defaultPrevented).toBe(true);

    expect(excalidraw).not.toHaveBeenCalled();
  });

  it("lets the pen's touchstart through", () => {
    const { canvas, excalidraw } = setup();

    const touch = touchEvent("touchstart", "stylus");
    canvas.dispatchEvent(touch);

    expect(touch.defaultPrevented).toBe(false);
    expect(excalidraw).toHaveBeenCalledOnce();
  });

  it("window blur forgets every pointer", () => {
    const { canvas, pen } = setup();

    canvas.dispatchEvent(pointerEvent("pointerdown", "touch", 11));
    expect(pen.snapshot().fingers).toBe(1);

    canvas.dispatchEvent(new Event("blur"));
    expect(pen.snapshot().fingers).toBe(0);
  });

  it("unbinding removes every listener", () => {
    const { canvas, unbind, excalidraw } = setup();

    unbind();
    canvas.dispatchEvent(pointerEvent("pointerdown", "touch", 11));

    expect(excalidraw).toHaveBeenCalledOnce();
  });
});
