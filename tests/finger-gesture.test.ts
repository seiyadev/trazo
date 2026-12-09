import { describe, expect, it } from "vitest";

import { beginGesture, gestureTarget, IDLE_GESTURE } from "@/lib/pen/finger-gesture";
import { type CanvasViewport, MAX_ZOOM, type Point, screenToScene } from "@/lib/pen/viewport-math";

const viewport: CanvasViewport = { scrollX: 0, scrollY: 0, zoom: 1, offsetLeft: 20, offsetTop: 50 };
const PAN = { oneFingerPan: true };

const fingers = (...points: Point[]) => new Map(points.map((point, index) => [index + 11, point]));

describe("finger-gesture", () => {
  it("one finger pans, or stays idle when one-finger pan is off", () => {
    const one = fingers({ x: 100, y: 100 });

    expect(beginGesture(one, viewport, PAN).kind).toBe("pan");
    expect(beginGesture(one, viewport, { oneFingerPan: false })).toBe(IDLE_GESTURE);
    expect(beginGesture(new Map(), viewport, PAN)).toBe(IDLE_GESTURE);
  });

  it("a pan keeps the scene point under the finger", () => {
    const gesture = beginGesture(fingers({ x: 100, y: 100 }), viewport, PAN);
    const moved = fingers({ x: 160, y: 70 });
    const target = gestureTarget(gesture, moved, viewport);

    expect(target).not.toBeNull();
    const after = screenToScene({ x: 160, y: 70 }, { ...viewport, ...target! });
    expect(after.x).toBeCloseTo(80);
    expect(after.y).toBeCloseTo(50);
    expect(target!.zoom).toBe(1);
  });

  it("two fingers pinch; with three, the first two are used", () => {
    const three = fingers({ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 500, y: 500 });
    const gesture = beginGesture(three, viewport, PAN);

    expect(gesture.kind).toBe("pinch");
    expect(gesture.kind === "pinch" && gesture.pointerIds).toEqual([11, 12]);
  });

  it("a ×2 pinch doubles the zoom and keeps the scene point under the midpoint", () => {
    const start = fingers({ x: 100, y: 100 }, { x: 200, y: 100 });
    const gesture = beginGesture(start, viewport, PAN);
    const anchor = screenToScene({ x: 150, y: 100 }, viewport);

    const spread = fingers({ x: 50, y: 120 }, { x: 250, y: 120 });
    const target = gestureTarget(gesture, spread, viewport)!;

    expect(target.zoom).toBe(2);
    const after = screenToScene({ x: 150, y: 120 }, { ...viewport, ...target });
    expect(after.x).toBeCloseTo(anchor.x);
    expect(after.y).toBeCloseTo(anchor.y);
  });

  it("keeps the anchor under the midpoint when zoom hits the limit", () => {
    const start = fingers({ x: 100, y: 100 }, { x: 101, y: 100 });
    const gesture = beginGesture(start, { ...viewport, zoom: 20 }, PAN);
    const anchor = screenToScene({ x: 100.5, y: 100 }, { ...viewport, zoom: 20 });

    const target = gestureTarget(gesture, fingers({ x: 0, y: 100 }, { x: 201, y: 100 }), viewport)!;

    expect(target.zoom).toBe(MAX_ZOOM);
    const after = screenToScene({ x: 100.5, y: 100 }, { ...viewport, ...target });
    expect(after.x).toBeCloseTo(anchor.x);
  });

  it("keeps zoom unchanged when both fingers start on the same point", () => {
    const same = fingers({ x: 100, y: 100 }, { x: 100, y: 100 });
    const gesture = beginGesture(same, viewport, PAN);

    expect(gestureTarget(gesture, fingers({ x: 90, y: 100 }, { x: 130, y: 100 }), viewport)!.zoom).toBe(1);
  });

  it("returns null when idle or when a tracked finger is missing", () => {
    expect(gestureTarget(IDLE_GESTURE, fingers({ x: 1, y: 1 }), viewport)).toBeNull();

    const gesture = beginGesture(fingers({ x: 1, y: 1 }, { x: 9, y: 9 }), viewport, PAN);
    expect(gestureTarget(gesture, fingers({ x: 1, y: 1 }), viewport)).toBeNull();
  });
});
