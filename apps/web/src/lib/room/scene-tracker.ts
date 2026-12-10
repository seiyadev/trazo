import { ROOM_MAX_ELEMENTS_PER_MESSAGE, WS_MAX_MESSAGE_BYTES } from "@trazo/shared";

/** Margen bajo el tope del servidor para el resto del mensaje. */
const MAX_CHUNK_BYTES = Math.floor(WS_MAX_MESSAGE_BYTES * 0.9);
const encoder = new TextEncoder();

interface Versioned {
  id: string;
  version: number;
}

/**
 * Qué versión de cada elemento ya conoce la sala (enviada o recibida): solo se manda lo que
 * cambió desde entonces, como hace excalidraw.com.
 */
export class SceneTracker {
  private readonly versions = new Map<string, number>();

  changes<T extends Versioned>(elements: readonly T[]): T[] {
    return elements.filter((element) => this.versions.get(element.id) !== element.version);
  }

  remember(elements: readonly Versioned[]): void {
    for (const element of elements) this.versions.set(element.id, element.version);
  }

  clear(): void {
    this.versions.clear();
  }
}

/**
 * Parte un envío para no pasar el tope de elementos ni de bytes por mensaje. Un elemento que por
 * sí solo excede el tope se omite: el servidor cerraría la conexión.
 */
export function chunkElements<T>(elements: readonly T[], maxBytes = MAX_CHUNK_BYTES): T[][] {
  const chunks: T[][] = [];
  let current: T[] = [];
  let bytes = 0;
  for (const element of elements) {
    // Bytes UTF-8, como los cuenta el servidor: un texto con acentos o CJK pesa más que su largo.
    const size = encoder.encode(JSON.stringify(element)).byteLength;
    if (size > maxBytes) continue;
    if (current.length >= ROOM_MAX_ELEMENTS_PER_MESSAGE || bytes + size > maxBytes) {
      chunks.push(current);
      current = [];
      bytes = 0;
    }
    current.push(element);
    bytes += size;
  }
  if (current.length) chunks.push(current);
  return chunks;
}
