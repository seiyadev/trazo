import { describe, expect, it } from "vitest";

import {
  applyColorMatrix,
  chain,
  DARK_CANVAS_MATRIX,
  hueRotate,
  IMAGE_PREINVERT_MATRIX,
  invert,
  type ColorMatrix,
} from "@/lib/excalidraw/color-matrix";

type Rgb = [number, number, number];

function filtered(color: Rgb, matrix: ColorMatrix, alpha = 255): number[] {
  const pixels = new Uint8ClampedArray([...color, alpha]);
  applyColorMatrix(pixels, matrix);
  return Array.from(pixels);
}

describe("color matrices", () => {
  it("match the CSS functions they stand for", () => {
    expect(filtered([10, 200, 90], invert(0.5))).toEqual([128, 128, 128, 255]);
    expect(filtered([10, 200, 90], hueRotate(0))).toEqual([10, 200, 90, 255]);
    expect(filtered([10, 200, 90], chain(invert(1), invert(1)))).toEqual([10, 200, 90, 255]);
  });

  it("never touch the alpha channel", () => {
    expect(filtered([255, 255, 255], DARK_CANVAS_MATRIX, 40)[3]).toBe(40);
  });

  it("darken the canvas like Excalidraw: white paper becomes its #121212", () => {
    expect(filtered([255, 255, 255], DARK_CANVAS_MATRIX)).toEqual([18, 18, 18, 255]);
    expect(filtered([0, 0, 0], DARK_CANVAS_MATRIX)).toEqual([237, 237, 237, 255]);
  });

  it("bring a pre-inverted image back close to its colors on the dark canvas", () => {
    const onDarkCanvas = chain(IMAGE_PREINVERT_MATRIX, DARK_CANVAS_MATRIX);
    const colors: Rgb[] = [
      [255, 255, 255],
      [0, 0, 0],
      [128, 128, 128],
      [200, 170, 120],
      [60, 40, 30],
    ];
    for (const color of colors) {
      const result = filtered(color, onDarkCanvas);
      color.forEach((channel, index) => expect(Math.abs(result[index]! - channel), `${color}`).toBeLessThanOrEqual(24));
    }
  });
});
