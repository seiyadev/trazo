import { compactTombstone, latestUpdate, type SyncElement } from "@trazo/shared";

import { writeBoardFields } from "@/lib/db/boards";
import { db } from "@/lib/db/schema";
import type { Board, BoardId, FileRecord, PersistedAppState, SceneRecord, Viewport } from "@/lib/db/types";
import { samePersistedAppState } from "@/lib/excalidraw/scene-utils";
import type { ExcalidrawElement } from "@/lib/excalidraw/types";
import { buildSearchText, collectFileIds, countFreedraw } from "@/lib/search";
import { enqueue, syncTables } from "@/lib/sync/local-writes";
import { sceneVersionHash } from "@/lib/sync/scene-hash";
import { mergeScene } from "@/lib/sync/scene-merge";

export interface LoadedScene {
  scene: SceneRecord;
  files: FileRecord[];
}

/** Escena + todas las imágenes referenciadas, leídas en una sola transacción. */
export async function loadBoardScene(boardId: BoardId): Promise<LoadedScene | null> {
  return db.transaction("rw", db.scenes, db.files, async () => {
    const scene = await db.scenes.get(boardId);
    if (!scene) return null;
    const files = (await db.files.bulkGet(scene.fileIds)).filter(
      (file): file is FileRecord => file !== undefined,
    );
    const now = Date.now();
    await db.files.bulkUpdate(files.map((file) => ({ key: file.id, changes: { lastRetrieved: now } })));
    return { scene, files };
  });
}

/** Tablas que toca un merge de escena. */
export const sceneTables = () => [db.boards, db.scenes, db.tombstones, ...syncTables()];

export interface MergeElementsOptions {
  /** Llegó del servidor: las lápidas ya están confirmadas y nada vuelve al outbox. */
  fromServer?: boolean;
  /** Hash que ya calculó el editor para estos mismos elementos (evita recalcular la miniatura). */
  knownHash?: { elements: readonly ExcalidrawElement[]; hash: number };
}

export interface MergeElementsResult {
  visible: ExcalidrawElement[];
  changed: number;
  /** Entrantes que perdieron contra una versión distinta de este dispositivo. */
  lost: number;
}

const sameList = (a: readonly ExcalidrawElement[], b: readonly ExcalidrawElement[]) =>
  a.length === b.length && a.every((element, i) => element === b[i]);

/**
 * Combina elementos en la escena guardada con la regla de Excalidraw y las lápidas del tablero.
 * Debe correr dentro de una transacción sobre `sceneTables()`.
 */
export async function mergeElementsIntoScene(
  board: Board,
  incoming: readonly (ExcalidrawElement | SyncElement)[],
  { fromServer = false, knownHash }: MergeElementsOptions = {},
): Promise<MergeElementsResult> {
  const scene = await db.scenes.get(board.id);
  const stored = scene?.elements ?? [];
  const tombstones = await db.tombstones.where("boardId").equals(board.id).toArray();
  const merge = mergeScene({ stored, tombstones: tombstones.map((record) => record.element), incoming });
  if (merge.changed.length === 0) return { visible: [...stored], changed: 0, lost: merge.lost.length };

  const now = Date.now();
  await db.tombstones.bulkPut(
    merge.newTombstones.map((element) => ({
      boardId: board.id,
      id: element.id,
      element: compactTombstone(element),
      deletedAt: now,
      ackedAt: fromServer ? now : null,
    })),
  );
  if (merge.revivedIds.length) await db.tombstones.bulkDelete(merge.revivedIds.map((id) => [board.id, id]));

  await db.scenes.put({
    boardId: board.id,
    elements: merge.visible,
    appState: scene?.appState ?? {},
    viewport: scene?.viewport ?? null,
    fileIds: collectFileIds(merge.visible),
  });
  const sceneHash = knownHash && sameList(knownHash.elements, merge.visible) ? knownHash.hash : sceneVersionHash(merge.visible);
  await db.boards.update(board.id, {
    // Último cambio de contenido según los elementos: absorber un cambio remoto no sube el
    // tablero al principio del dashboard en todos los dispositivos.
    updatedAt: latestUpdate(merge.changed, board.updatedAt),
    sceneHash,
    freedrawCount: countFreedraw(merge.visible),
    searchText: buildSearchText(board.title, merge.visible),
  });
  if (!fromServer) await enqueue("scene", board.id);
  return { visible: merge.visible, changed: merge.changed.length, lost: merge.lost.length };
}

export interface SaveSceneInput {
  boardId: BoardId;
  /** Elementos no eliminados. */
  elements: readonly ExcalidrawElement[];
  /** Elementos que Excalidraw aún tiene marcados como borrados: se vuelven lápidas. */
  deleted?: readonly ExcalidrawElement[];
  appState: PersistedAppState;
  sceneHash: number;
  viewport?: Viewport | null;
  /**
   * Devuelve los datos de imagen de los FileIds que faltan en la base de datos. Se llama
   * dentro del guardado para reescribir los archivos que desaparecieron (GC desde otra pestaña).
   */
  resolveFiles: (missingIds: string[]) => Promise<FileRecord[]>;
}

export interface SaveSceneResult {
  freedrawCount: number;
  savedFiles: number;
}

/**
 * Guarda lo que tiene el editor. Nunca reemplaza la escena: la combina con lo guardado, así
 * un guardado tardío no pisa elementos que llegaron por sync mientras tanto.
 */
export async function saveBoardScene(input: SaveSceneInput): Promise<SaveSceneResult> {
  const fileIds = collectFileIds(input.elements);

  // Resolver los archivos faltantes antes de la transacción: la conversión dataURL → Blob es
  // trabajo asíncrono que no debe correr dentro de una transacción de IndexedDB.
  const stored = fileIds.length ? await db.files.where("id").anyOf(fileIds).primaryKeys() : [];
  const missing = fileIds.filter((id) => !stored.includes(id));
  const newFiles = missing.length ? await input.resolveFiles(missing) : [];

  return db.transaction("rw", [...sceneTables(), db.files], async () => {
    const board = await db.boards.get(input.boardId);
    if (!board) return { freedrawCount: countFreedraw(input.elements), savedFiles: 0 };
    if (newFiles.length) await db.files.bulkPut(newFiles);
    const { visible } = await mergeElementsIntoScene(board, [...input.elements, ...(input.deleted ?? [])], {
      knownHash: { elements: input.elements, hash: input.sceneHash },
    });

    const scene = await db.scenes.get(input.boardId);
    if (scene && !samePersistedAppState(scene.appState, input.appState)) {
      await writeBoardFields(board, ["appState"], {});
    }
    if (scene) {
      await db.scenes.update(input.boardId, {
        appState: input.appState,
        viewport: input.viewport === undefined ? scene.viewport : input.viewport,
      });
    }
    return { freedrawCount: countFreedraw(visible), savedFiles: newFiles.length };
  });
}

export async function saveViewport(boardId: BoardId, viewport: Viewport): Promise<void> {
  await db.scenes.update(boardId, { viewport });
}
