import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { INTERACTIVE_CANVAS } from "@/features/editor/pen-events";
import { bindPenHover } from "@/features/editor/pen-hover";
import {
  freedrawStrokeDiameter,
  HOVER_PREVIEW_TIMEOUT_MS,
  type HoverContext,
  hoverPreviewFor,
  type HoverSample,
} from "@/lib/pen/hover-preview";

const context: HoverContext = {
  enabled: true,
  viewMode: false,
  tool: "freedraw",
  strokeWidth: 2,
  strokeColor: "#1e1e1e",
  opacity: 100,
  zoom: 1,
};

const hover: HoverSample = { pointerType: "pen", buttons: 0, x: 100, y: 200, onCanvas: true };

describe("hover preview geometry", () => {
  it("matches perfect-freehand's width at mid pressure (≈ 6 × strokeWidth)", () => {
    expect(freedrawStrokeDiameter(2, 1)).toBeCloseTo(12.02, 2);
    expect(freedrawStrokeDiameter(2, 2)).toBeCloseTo(24.04, 2);
  });

  it("grows with pressure", () => {
    expect(freedrawStrokeDiameter(2, 1, 1)).toBeGreaterThan(freedrawStrokeDiameter(2, 1, 0.5));
    expect(freedrawStrokeDiameter(2, 1, 0)).toBeLessThan(freedrawStrokeDiameter(2, 1, 0.5));
  });

  it("previews a hovering pen with the freedraw tool", () => {
    const preview = hoverPreviewFor(hover, context);

    expect(preview).toMatchObject({ x: 100, y: 200, color: "#1e1e1e" });
    expect(preview!.diameter).toBeCloseTo(12.02, 2);
    expect(preview!.opacity).toBeCloseTo(0.6);
  });

  it("shows nothing when touching, off the canvas, with fingers or other tools", () => {
    expect(hoverPreviewFor({ ...hover, buttons: 1 }, context)).toBeNull();
    expect(hoverPreviewFor({ ...hover, onCanvas: false }, context)).toBeNull();
    expect(hoverPreviewFor({ ...hover, pointerType: "touch" }, context)).toBeNull();
    expect(hoverPreviewFor({ ...hover, pointerType: "mouse" }, context)).toBeNull();
    expect(hoverPreviewFor(hover, { ...context, tool: "rectangle" })).toBeNull();
  });

  it("shows nothing when disabled or read-only", () => {
    expect(hoverPreviewFor(hover, { ...context, enabled: false })).toBeNull();
    expect(hoverPreviewFor(hover, { ...context, viewMode: true })).toBeNull();
  });
});

class FakeCanvas extends EventTarget {
  matches(selector: string) {
    return selector === INTERACTIVE_CANVAS;
  }
}

function pointer(type: string, pointerType: string, buttons: number) {
  return Object.assign(new Event(type), { pointerType, buttons, clientX: 100, clientY: 200 });
}

function setup() {
  const canvas = new FakeCanvas();
  const renderer = { show: vi.fn(), hide: vi.fn() };
  const unbind = bindPenHover(canvas, () => context, renderer);
  return { canvas, renderer, unbind };
}

describe("bindPenHover", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("shows on pen hover and hides when the pen touches down", () => {
    const { canvas, renderer } = setup();

    canvas.dispatchEvent(pointer("pointermove", "pen", 0));
    expect(renderer.show).toHaveBeenCalledOnce();

    canvas.dispatchEvent(pointer("pointerdown", "pen", 1));
    expect(renderer.hide).toHaveBeenCalled();
  });

  it("hides on finger moves, when leaving the canvas and after the hover timeout", () => {
    const { canvas, renderer } = setup();

    canvas.dispatchEvent(pointer("pointermove", "touch", 1));
    expect(renderer.hide).toHaveBeenCalledTimes(1);

    canvas.dispatchEvent(pointer("pointerout", "pen", 0));
    expect(renderer.hide).toHaveBeenCalledTimes(2);

    canvas.dispatchEvent(pointer("pointermove", "pen", 0));
    vi.advanceTimersByTime(HOVER_PREVIEW_TIMEOUT_MS - 1);
    expect(renderer.hide).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(1);
    expect(renderer.hide).toHaveBeenCalledTimes(3);
  });

  it("unbinding hides the preview and stops listening", () => {
    const { canvas, renderer, unbind } = setup();

    unbind();
    canvas.dispatchEvent(pointer("pointermove", "pen", 0));

    expect(renderer.hide).toHaveBeenCalledOnce();
    expect(renderer.show).not.toHaveBeenCalled();
  });
});
