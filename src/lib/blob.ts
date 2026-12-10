import { AppError } from "@/lib/errors";

/** dataURL ("data:image/png;base64,…") → Blob. Funciona en navegadores y Node (fetch admite data:). */
export async function dataURLToBlob(dataURL: string): Promise<Blob> {
  const response = await fetch(dataURL);
  return response.blob();
}

/** Blob → dataURL, como espera BinaryFileData de Excalidraw. */
export async function blobToDataURL(blob: Blob): Promise<string> {
  if (typeof FileReader === "undefined") {
    // Node (pruebas): no hay FileReader.
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return `data:${blob.type || "application/octet-stream"};base64,${btoa(binary)}`;
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new AppError("file/unreadable", { cause: reader.error }));
    reader.readAsDataURL(blob);
  });
}

/** Dispara una descarga del navegador. Funciona en Safari/iPadOS (sin File System Access API). */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Nombre de archivo legible y seguro para el sistema de archivos, a partir del título de un tablero. */
export function safeFileName(title: string, fallback = "board"): string {
  const cleaned = title
    .normalize("NFC")
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\p{Cc}/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}
