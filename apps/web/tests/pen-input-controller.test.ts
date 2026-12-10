import { beforeEach, describe, expect, it, vi } from "vitest";

import { type PenInputDeps, type PenPointer, PenInputController } from "@/lib/pen/pen-input-controller";
import type { CanvasViewport, ViewportValue } from "@/lib/pen/viewport-math";

const PEN = 1;
const FINGER_A = 11;
const FINGER_B = 12;

const START: CanvasViewport = { scrollX: 0, scrollY: 0, zoom: 1, offsetLeft: 0, offsetTop: 0 };

function pointer(pointerType: string, pointerId: number, x: number, y: number, onCanvas = true): PenPointer {
  return { pointerType, pointerId, x, y, onCanvas };
}

const finger = (id: number, x: number, y: number, onCanvas = true) => pointer("touch", id, x, y, onCanvas);
const pen = (x: number, y: number, onCanvas = true) => pointer("pen", PEN, x, y, onCanvas);

function setup(options: { active?: boolean; oneFingerPan?: boolean } = {}) {
  const state = { active: options.active ?? true, oneFingerPan: options.oneFingerPan ?? true };
  const frames: Array<() => void> = [];
  const applied: Array<{ next: ViewportValue; settled: boolean }> = [];

  const deps: PenInputDeps = {
    isActive: () => state.active,
    oneFingerPan: () => state.oneFingerPan,
    readViewport: () => START,
    applyViewport: (next, settled) => applied.push({ next, settled }),
    requestFrame: (callback) => {
      frames.push(callback);
      return () => frames.splice(frames.indexOf(callback), 1);
    },
    onFingerDown: vi.fn(),
  };

  const runFrame = () => frames.splice(0).forEach((callback) => callback());
  return { controller: new PenInputController(deps), deps, state, applied, frames, runFrame };
}

describe("PenInputController", () => {
  let ctx: ReturnType<typeof setup>;

  beforeEach(() => {
    ctx = setup();
  });

  it("passes everything while pen mode is off", () => {
    const { controller, applied } = setup({ active: false });

    expect(controller.pointerDown(finger(FINGER_A, 10, 10))).toBe("pass");
    expect(controller.pointerMove(finger(FINGER_A, 50, 10))).toBe("pass");
    expect(controller.pointerUp(finger(FINGER_A, 50, 10))).toBe("pass");
    expect(controller.touchStart([{ touchType: "direct" }], true)).toBe("pass");
    expect(controller.contextMenu("touch", true)).toBe("pass");
    expect(applied).toEqual([]);
  });

  it("always passes mouse and pen", () => {
    const { controller } = ctx;

    expect(controller.pointerDown(pointer("mouse", 1, 0, 0))).toBe("pass");
    expect(controller.pointerDown(pen(0, 0))).toBe("pass");
    expect(controller.pointerMove(pen(5, 5))).toBe("pass");
    expect(controller.pointerUp(pen(5, 5))).toBe("pass");
  });

  it("lets fingers that start off the canvas reach the UI", () => {
    const { controller } = ctx;

    expect(controller.pointerDown(finger(FINGER_A, 10, 10, false))).toBe("pass");
    expect(controller.pointerMove(finger(FINGER_A, 20, 10, false))).toBe("pass");
    expect(controller.snapshot().fingers).toBe(0);
  });

  it("a one-finger pan applies once per frame and settles on lift", () => {
    const { controller, applied, runFrame, deps } = ctx;

    expect(controller.pointerDown(finger(FINGER_A, 100, 100))).toBe("swallow");
    expect(deps.onFingerDown).toHaveBeenCalledOnce();
    controller.pointerMove(finger(FINGER_A, 110, 100));
    controller.pointerMove(finger(FINGER_A, 120, 100));
    controller.pointerMove(finger(FINGER_A, 130, 90));
    runFrame();

    expect(applied).toEqual([{ next: { scrollX: 30, scrollY: -10, zoom: 1 }, settled: false }]);

    expect(controller.pointerUp(finger(FINGER_A, 130, 90))).toBe("swallow");
    expect(applied.at(-1)).toEqual({ next: { scrollX: 30, scrollY: -10, zoom: 1 }, settled: true });
    expect(controller.snapshot()).toEqual({ fingers: 0, pens: 0, gesture: "idle" });
  });

  it("a tap without movement applies nothing", () => {
    const { controller, applied, runFrame } = ctx;

    controller.pointerDown(finger(FINGER_A, 100, 100));
    controller.pointerUp(finger(FINGER_A, 100, 100));
    runFrame();

    expect(applied).toEqual([]);
  });

  it("with one-finger pan off, one finger does nothing but two still pinch", () => {
    const { controller, applied, runFrame } = setup({ oneFingerPan: false });

    expect(controller.pointerDown(finger(FINGER_A, 100, 100))).toBe("swallow");
    controller.pointerMove(finger(FINGER_A, 200, 100));
    runFrame();
    expect(applied).toEqual([]);

    controller.pointerDown(finger(FINGER_B, 300, 100));
    controller.pointerMove(finger(FINGER_B, 400, 100));
    runFrame();

    expect(applied.at(-1)?.next.zoom).toBe(2);
  });

  it("going from two fingers to one continues as a pan without a jump", () => {
    const { controller, applied, runFrame } = ctx;

    controller.pointerDown(finger(FINGER_A, 100, 100));
    controller.pointerDown(finger(FINGER_B, 200, 100));
    controller.pointerMove(finger(FINGER_B, 300, 100));
    runFrame();
    const afterPinch = applied.at(-1)!.next;

    controller.pointerUp(finger(FINGER_B, 300, 100));
    controller.pointerMove(finger(FINGER_A, 100, 100));
    runFrame();

    expect(applied.at(-1)!.next).toEqual(afterPinch);
  });

  it("the pen cancels a finger gesture; later finger moves change nothing", () => {
    const { controller, applied, runFrame } = ctx;

    controller.pointerDown(finger(FINGER_A, 100, 100));
    controller.pointerMove(finger(FINGER_A, 120, 100));
    expect(controller.pointerDown(pen(300, 300))).toBe("pass");
    expect(applied.at(-1)?.settled).toBe(true);
    const count = applied.length;

    expect(controller.pointerMove(finger(FINGER_A, 200, 100))).toBe("swallow");
    runFrame();

    expect(applied).toHaveLength(count);
    expect(controller.snapshot().gesture).toBe("idle");
  });

  it("swallows any finger while the pen is down, even off the canvas", () => {
    const { controller, applied, runFrame } = ctx;

    controller.pointerDown(pen(300, 300));
    expect(controller.pointerDown(finger(FINGER_A, 10, 10, false))).toBe("swallow");
    expect(controller.pointerMove(finger(FINGER_A, 60, 10, false))).toBe("swallow");
    expect(controller.pointerUp(finger(FINGER_A, 60, 10, false))).toBe("swallow");
    runFrame();

    expect(applied).toEqual([]);
  });

  it("tracks the pen even before pen mode turns on", () => {
    const { controller, state } = setup({ active: false });

    controller.pointerDown(pen(300, 300));
    state.active = true;

    expect(controller.pointerDown(finger(FINGER_A, 10, 10))).toBe("swallow");
    expect(controller.snapshot()).toEqual({ fingers: 1, pens: 1, gesture: "idle" });
  });

  it("treats pointercancel like pointerup", () => {
    const { controller } = ctx;

    controller.pointerDown(finger(FINGER_A, 100, 100));
    expect(controller.pointerUp(finger(FINGER_A, 100, 100))).toBe("swallow");
    expect(controller.snapshot().fingers).toBe(0);
  });

  it("touchstart and touchend follow the policy only on the canvas", () => {
    const { controller } = ctx;

    expect(controller.touchStart([{ touchType: "direct" }], false)).toBe("pass");
    expect(controller.touchStart([{ touchType: "direct" }], true)).toBe("swallow");

    controller.pointerDown(pen(0, 0));
    expect(controller.touchStart([{}], true)).toBe("pass");
    controller.pointerUp(pen(0, 0));
    expect(controller.touchEnd([{}], [], true)).toBe("pass");
  });

  it("swallows Safari gesture events only while it owns fingers", () => {
    const { controller } = ctx;

    expect(controller.safariGesture("start")).toBe("pass");
    expect(controller.safariGesture("end")).toBe("pass");

    controller.pointerDown(finger(FINGER_A, 100, 100));
    controller.pointerDown(finger(FINGER_B, 200, 100));
    expect(controller.safariGesture("start")).toBe("swallow");
    controller.pointerUp(finger(FINGER_A, 100, 100));
    controller.pointerUp(finger(FINGER_B, 200, 100));
    expect(controller.safariGesture("change")).toBe("swallow");
    expect(controller.safariGesture("end")).toBe("swallow");
    expect(controller.safariGesture("change")).toBe("pass");
  });

  it("reset settles the gesture and forgets every pointer", () => {
    const { controller, applied } = ctx;

    controller.pointerDown(finger(FINGER_A, 100, 100));
    controller.pointerMove(finger(FINGER_A, 150, 100));
    controller.reset();

    expect(applied.at(-1)?.settled).toBe(true);
    expect(controller.snapshot()).toEqual({ fingers: 0, pens: 0, gesture: "idle" });
  });
});
