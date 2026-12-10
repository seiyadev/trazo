import { describe, expect, it } from "vitest";

import {
  type CanvasViewport,
  distance,
  MAX_ZOOM,
  midpoint,
  MIN_ZOOM,
  normalizeZoom,
  pinSceneToScreen,
  screenToScene,
} from "@/lib/pen/viewport-math";

const viewport: CanvasViewport = { scrollX: 40, scrollY: -25, zoom: 2, offsetLeft: 10, offsetTop: 60 };

describe("viewport-math", () => {
  it("clamps zoom to Excalidraw's limits and rounds to 6 decimals", () => {
    expect(normalizeZoom(0.01)).toBe(MIN_ZOOM);
    expect(normalizeZoom(100)).toBe(MAX_ZOOM);
    expect(normalizeZoom(1.23456789)).toBe(1.234568);
  });

  it("converts screen to scene like viewportCoordsToSceneCoords", () => {
    expect(screenToScene({ x: 110, y: 160 }, viewport)).toEqual({ x: 10, y: 75 });
  });

  it("pins a scene point back under the same screen point", () => {
    const screen = { x: 300, y: 420 };
    const scene = screenToScene(screen, viewport);
    const pinned = pinSceneToScreen(scene, screen, viewport.zoom, viewport);

    expect(pinned.scrollX).toBeCloseTo(viewport.scrollX);
    expect(pinned.scrollY).toBeCloseTo(viewport.scrollY);
    expect(pinned.zoom).toBe(viewport.zoom);
  });

  it("a pan of d screen pixels moves the scroll by d / zoom", () => {
    const start = { x: 200, y: 200 };
    const scene = screenToScene(start, viewport);
    const moved = pinSceneToScreen(scene, { x: 260, y: 180 }, viewport.zoom, viewport);

    expect(moved.scrollX - viewport.scrollX).toBeCloseTo(60 / viewport.zoom);
    expect(moved.scrollY - viewport.scrollY).toBeCloseTo(-20 / viewport.zoom);
  });

  it("measures midpoint and distance", () => {
    expect(midpoint({ x: 0, y: 0 }, { x: 10, y: 20 })).toEqual({ x: 5, y: 10 });
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });
});
