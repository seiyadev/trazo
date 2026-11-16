import type { ExcalidrawElement } from "@/lib/excalidraw/types";

/** Lowercase, accent-insensitive form used for every search comparison. */
export function normalizeForSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Text that lives inside a scene: text elements (the original text, before
 * wrapping) and frame names. Same idea as Excalidraw's getTextFromElements,
 * kept pure so it runs in tests and in the dashboard without Excalidraw.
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

/** Searchable text stored on the board: title + scene text, normalized. */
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

/** FileIds of the image elements still present in the scene. */
export function collectFileIds(elements: readonly ExcalidrawElement[]): string[] {
  const ids = new Set<string>();
  for (const element of elements) {
    if (!element.isDeleted && element.type === "image" && element.fileId) ids.add(element.fileId);
  }
  return [...ids];
}

/** Every whitespace-separated term of the query must appear in the haystack. */
export function matchesQuery(searchText: string, query: string): boolean {
  const terms = normalizeForSearch(query).split(" ").filter(Boolean);
  return terms.every((term) => searchText.includes(term));
}
