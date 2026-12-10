import { compareElementOrder, elementWins, type SyncElement } from "@trazo/shared";

import type { ExcalidrawElement } from "@/lib/excalidraw/types";

type AnyElement = ExcalidrawElement | SyncElement;

export interface SceneMergeInput {
  /** Elementos visibles guardados. */
  stored: readonly ExcalidrawElement[];
  /** Lápidas conocidas del tablero. */
  tombstones: readonly SyncElement[];
  /** Lo que llega: del editor (visibles y borrados) o del servidor. */
  incoming: readonly AnyElement[];
}

export interface SceneMergeResult {
  /** Visibles, en el orden de Excalidraw. */
  visible: ExcalidrawElement[];
  /** Lápidas nuevas o más recientes. */
  newTombstones: SyncElement[];
  /** Ids cuya lápida perdió contra un elemento visible más nuevo. */
  revivedIds: string[];
  /** Elementos entrantes que ganaron (lo que cambió respecto de lo guardado). */
  changed: AnyElement[];
  /** Entrantes que perdieron contra una versión distinta guardada aquí. */
  lost: AnyElement[];
}

const asSync = (element: AnyElement) => element as unknown as SyncElement;

/**
 * Orden de Excalidraw (índice fraccionario, luego id) cuando todos tienen índice; si no
 * (datos de prueba o anteriores a los índices) se conserva el orden de llegada.
 */
function inSceneOrder(elements: ExcalidrawElement[]): ExcalidrawElement[] {
  if (!elements.every((element) => typeof element.index === "string")) return elements;
  return [...elements].sort((a, b) => compareElementOrder(asSync(a), asSync(b)));
}

/**
 * Merge de una escena con la regla de Excalidraw: guardado + lápidas + entrante. Un guardado
 * tardío o un pull atrasado nunca pisa elementos que no conocía, y un borrado sobrevive a una
 * versión vieja del mismo elemento.
 */
export function mergeScene({ stored, tombstones, incoming }: SceneMergeInput): SceneMergeResult {
  const current = new Map<string, AnyElement>();
  for (const element of stored) current.set(element.id, element);
  for (const tombstone of tombstones) {
    const visible = current.get(tombstone.id);
    if (!visible || elementWins(tombstone, asSync(visible))) current.set(tombstone.id, tombstone);
  }

  const tombstoneIds = new Set(tombstones.map((tombstone) => tombstone.id));
  const result: SceneMergeResult = { visible: [], newTombstones: [], revivedIds: [], changed: [], lost: [] };
  for (const element of incoming) {
    const before = current.get(element.id);
    // Creado y borrado sin haberse guardado nunca: no hay nada que propagar.
    if (element.isDeleted && !before) continue;
    if (!elementWins(asSync(element), before ? asSync(before) : undefined)) {
      if (before && (before.version !== element.version || before.versionNonce !== element.versionNonce)) {
        result.lost.push(element);
      }
      continue;
    }
    current.set(element.id, element);
    result.changed.push(element);
    if (element.isDeleted) result.newTombstones.push(asSync(element));
    else if (tombstoneIds.has(element.id)) result.revivedIds.push(element.id);
  }

  result.visible = inSceneOrder([...current.values()].filter((element) => !element.isDeleted) as ExcalidrawElement[]);
  return result;
}
