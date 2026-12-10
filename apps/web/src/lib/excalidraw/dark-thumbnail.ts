/**
 * Miniatura oscura como la pinta el editor de Excalidraw: imágenes pre-invertidas y el lienzo
 * entero oscurecido. Se hace sobre píxeles porque el canvas de WebKit ignora `ctx.filter` y la
 * exportación oscura de Excalidraw 0.18.1 invierte también las imágenes.
 */
import { blobToDataURL, dataURLToBlob } from "@/lib/blob";
import { applyColorMatrix, IMAGE_PREINVERT_MATRIX, type ColorMatrix } from "@/lib/excalidraw/color-matrix";
import type { BinaryFileData, BinaryFiles } from "@/lib/excalidraw/types";

/** Excalidraw no invierte los SVG en oscuro. */
const SVG_MIME_TYPE = "image/svg+xml";

/** Aplica el filtro de color a todos los píxeles del lienzo. */
export function filterCanvas(canvas: HTMLCanvasElement, matrix: ColorMatrix): void {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("2d context unavailable");
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  applyColorMatrix(image.data, matrix);
  context.putImageData(image, 0, 0);
}

async function preinvertImage(file: BinaryFileData): Promise<BinaryFileData> {
  if (file.mimeType === SVG_MIME_TYPE) return file;
  const bitmap = await createImageBitmap(await dataURLToBlob(file.dataURL));
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
  bitmap.close();
  filterCanvas(canvas, IMAGE_PREINVERT_MATRIX);
  const dataURL = await blobToDataURL(await canvasToPng(canvas));
  return { ...file, mimeType: "image/png", dataURL: dataURL as BinaryFileData["dataURL"] };
}

/** Las imágenes `ids` de `files`, pre-invertidas para pintarse sobre el lienzo oscuro. */
export async function preinvertImages(files: BinaryFiles, ids: readonly string[]): Promise<BinaryFiles> {
  const present = ids.map((id) => files[id]).filter((file) => file !== undefined);
  // Una tras otra: cada imagen a tamaño completo ocupa su propio lienzo.
  const inverted: BinaryFileData[] = [];
  for (const file of present) inverted.push(await preinvertImage(file));
  return Object.fromEntries(inverted.map((file) => [file.id, file]));
}

export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("canvas.toBlob failed"))), "image/png");
  });
}
