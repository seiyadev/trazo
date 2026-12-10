/**
 * Funciones de color de CSS `filter` como matrices afines sobre RGB en 0–1 (Filter Effects,
 * espacio sRGB). Sirven para filtrar píxeles sin `ctx.filter`, que el canvas de WebKit no aplica.
 */

/** Tres filas (R, G, B): coeficientes de r, g, b y un desplazamiento. */
export type ColorMatrix = readonly (readonly [number, number, number, number])[];

/** Pesos de luminancia de la especificación para `hue-rotate` y `saturate`. */
const LUMA_R = 0.213;
const LUMA_G = 0.715;
const LUMA_B = 0.072;
const CHANNEL_MAX = 255;
const RGBA = 4;

export function invert(amount: number): ColorMatrix {
  const scale = 1 - 2 * amount;
  return [
    [scale, 0, 0, amount],
    [0, scale, 0, amount],
    [0, 0, scale, amount],
  ];
}

export function hueRotate(degrees: number): ColorMatrix {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return [
    [LUMA_R + cos * (1 - LUMA_R) - sin * LUMA_R, LUMA_G - cos * LUMA_G - sin * LUMA_G, LUMA_B - cos * LUMA_B + sin * (1 - LUMA_B), 0],
    [LUMA_R - cos * LUMA_R + sin * 0.143, LUMA_G + cos * (1 - LUMA_G) + sin * 0.14, LUMA_B - cos * LUMA_B - sin * 0.283, 0],
    [LUMA_R - cos * LUMA_R - sin * (1 - LUMA_R), LUMA_G - cos * LUMA_G + sin * LUMA_G, LUMA_B + cos * (1 - LUMA_B) + sin * LUMA_B, 0],
  ];
}

export function saturate(amount: number): ColorMatrix {
  return [
    [LUMA_R + (1 - LUMA_R) * amount, LUMA_G - LUMA_G * amount, LUMA_B - LUMA_B * amount, 0],
    [LUMA_R - LUMA_R * amount, LUMA_G + (1 - LUMA_G) * amount, LUMA_B - LUMA_B * amount, 0],
    [LUMA_R - LUMA_R * amount, LUMA_G - LUMA_G * amount, LUMA_B + (1 - LUMA_B) * amount, 0],
  ];
}

/** `second` después de `first`. */
function compose(first: ColorMatrix, second: ColorMatrix): ColorMatrix {
  return second.map((row) => {
    const [a, b, c, offset] = row;
    const column = (index: number) => a * first[0]![index]! + b * first[1]![index]! + c * first[2]![index]!;
    return [column(0), column(1), column(2), column(3) + offset] as const;
  });
}

/** Las matrices aplicadas en orden, como una lista de funciones en `filter`. */
export function chain(...matrices: ColorMatrix[]): ColorMatrix {
  return matrices.reduce(compose);
}

/** Filtra píxeles RGBA (0–255) en su lugar; el alfa no cambia. */
export function applyColorMatrix(pixels: Uint8ClampedArray, matrix: ColorMatrix): void {
  const [red, green, blue] = matrix as [ColorMatrix[number], ColorMatrix[number], ColorMatrix[number]];
  for (let i = 0; i < pixels.length; i += RGBA) {
    const r = pixels[i]! / CHANNEL_MAX;
    const g = pixels[i + 1]! / CHANNEL_MAX;
    const b = pixels[i + 2]! / CHANNEL_MAX;
    // Uint8ClampedArray recorta y redondea al asignar.
    pixels[i] = (red[0] * r + red[1] * g + red[2] * b + red[3]) * CHANNEL_MAX;
    pixels[i + 1] = (green[0] * r + green[1] * g + green[2] * b + green[3]) * CHANNEL_MAX;
    pixels[i + 2] = (blue[0] * r + blue[1] * g + blue[2] * b + blue[3]) * CHANNEL_MAX;
  }
}

/** `THEME_FILTER` de Excalidraw 0.18.1: así oscurece su lienzo (y la clase `excalidraw-dark-filter`). */
export const DARK_CANVAS_MATRIX = chain(invert(0.93), hueRotate(180));

/**
 * `IMAGE_INVERT_FILTER` de Excalidraw 0.18.1: invierte las imágenes antes de pintarlas para que
 * el lienzo oscuro las devuelva a sus colores.
 */
export const IMAGE_PREINVERT_MATRIX = chain(invert(1), hueRotate(180), saturate(1.25));
