import type { ExcalidrawElement } from "@/lib/excalidraw/types";

/** Forma en minúsculas y sin distinguir acentos, usada en toda comparación de búsqueda. */
export function normalizeForSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Texto que vive dentro de una escena: elementos de texto (el texto original, antes
 * del ajuste de línea) y nombres de frames. Misma idea que getTextFromElements de Excalidraw,
 * mantenida pura para que corra en pruebas y en el dashboard sin Excalidraw.
 */
export function extractSceneText(elements: readonly ExcalidrawElement[]): string {
  const parts: string[] = [];
  for (const element of elements) {
    if (element.isDeleted) continue;
    if (element.type === "text") {
      parts.push(element.originalText || element.text);
    } else if ((element.type === "frame" || element.type === "magicframe") && element.name) {
      parts.push(element.name);
    }
  }
  return parts.join("\n");
}

/** Texto buscable guardado en el tablero: título + texto de la escena, normalizado. */
export function buildSearchText(title: string, elements: readonly ExcalidrawElement[]): string {
  return normalizeForSearch(`${title}\n${extractSceneText(elements)}`);
}

export function countFreedraw(elements: readonly ExcalidrawElement[]): number {
  let count = 0;
  for (const element of elements) {
    if (!element.isDeleted && element.type === "freedraw") count += 1;
  }
  return count;
}

/** FileIds de los elementos de imagen que siguen presentes en la escena. */
export function collectFileIds(elements: readonly ExcalidrawElement[]): string[] {
  const ids = new Set<string>();
  for (const element of elements) {
    if (!element.isDeleted && element.type === "image" && element.fileId) ids.add(element.fileId);
  }
  return [...ids];
}

/** Cada término de la consulta, separado por espacios, debe aparecer en el texto donde se busca. */
export function matchesQuery(searchText: string, query: string): boolean {
  const terms = normalizeForSearch(query).split(" ").filter(Boolean);
  return terms.every((term) => searchText.includes(term));
}
