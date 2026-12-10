interface SceneImage {
  id: string;
  type: string;
  isDeleted: boolean;
  fileId?: string | null;
}

/** Ids de los elementos de imagen visibles cuyo archivo cumple `matches`. */
export function imageElementIds(elements: readonly SceneImage[], matches: (fileId: string) => boolean): string[] {
  return elements
    .filter((element) => element.type === "image" && !element.isDeleted && element.fileId && matches(element.fileId))
    .map((element) => element.id);
}

/** Archivos de imagen que usan estos elementos (borrados incluidos: la sala ya los conoce). */
export function imageFileIds(elements: readonly SceneImage[]): string[] {
  return elements.flatMap((element) => (element.type === "image" && element.fileId ? [element.fileId] : []));
}
