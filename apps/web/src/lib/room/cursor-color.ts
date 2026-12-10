import { normalizeHex } from "@/lib/labels/colors";

/*
 * Excalidraw 0.18.1 ignora `Collaborator.color`: pinta el cursor, la selección y el láser de cada
 * quien con `hsl(|hash(id)| % 37 · 10, 100%, 83%)` (su getClientColor), donde `id` es el de
 * Collaborator. Para que el cursor tenga el color de la persona (el de su nombre, "Nutria azul", y
 * el de su avatar en la barra), le damos un `id` cuyo hash cae en ese tono. Excalidraw solo usa ese
 * id para el color y para agrupar su lista de avatares, que trazo oculta.
 */
const HUE_STEPS = 37;
const DEGREES_PER_STEP = 10;
const SUFFIX_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

/** El hash de Excalidraw (hashToInteger), con sus mismas operaciones para dar el mismo número. */
export function excalidrawHash(id: string): number {
  let hash = 0;
  for (let index = 0; index < id.length; index++) {
    hash = (hash << 5) - hash + id.charCodeAt(index);
  }
  return hash;
}

/** El tono, en pasos de 10° (0–36), con que Excalidraw pinta a quien tiene este id. */
export function excalidrawHueStep(id: string): number {
  return Math.abs(excalidrawHash(id)) % HUE_STEPS;
}

/** Tono HSL (0–360) de un `#rrggbb`; null para grises, que no tienen tono. */
export function hueOf(hex: `#${string}`): number | null {
  const [r, g, b] = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  if (delta === 0) return null;
  const sector = max === r ? ((g - b) / delta + 6) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return sector * 60;
}

/**
 * El id que se le da a Excalidraw para pintar a `peerId` en el tono de `color`: el mismo id con un
 * sufijo corto que lo hace caer en ese tono. Sin tono (gris o color inválido) queda el id tal cual.
 * Siempre igual para la misma entrada, y único porque empieza con el id de la persona.
 */
export function cursorColorId(peerId: string, color: string): string {
  const hex = normalizeHex(color);
  const hue = hex ? hueOf(hex) : null;
  if (hue === null) return peerId;
  const target = Math.round(hue / DEGREES_PER_STEP);
  for (const first of SUFFIX_ALPHABET) {
    for (const second of SUFFIX_ALPHABET) {
      const candidate = `${peerId}:${first}${second}`;
      if (excalidrawHueStep(candidate) === target) return candidate;
    }
  }
  return peerId;
}
