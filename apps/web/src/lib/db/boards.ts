import { nanoid } from "nanoid";

import { getMessages } from "@/i18n";
import { TRASH_RETENTION_DAYS, days } from "@/lib/constants";
import { collectGarbageFiles } from "@/lib/db/files";
import { db } from "@/lib/db/schema";
import type {
  Board,
  BoardId,
  FileRecord,
  FolderId,
  PersistedAppState,
  SceneRecord,
  TagId,
  ThumbnailRecord,
} from "@/lib/db/types";
import type { ExcalidrawElement } from "@/lib/excalidraw/types";
import { buildSearchText, collectFileIds, countFreedraw, normalizeForSearch } from "@/lib/search";

export const newId = () => nanoid(12);

/** Sin título, el tablero toma el nombre por defecto del idioma activo al crearse (no se re-traduce después). */
export function cleanTitle(title: string | undefined | null): string {
  const trimmed = (title ?? "").replace(/\s+/g, " ").trim();
  return trimmed.slice(0, 200) || getMessages().board.untitled;
}

interface CreateBoardInput {
  title?: string;
  folderId?: FolderId | null;
  tagIds?: TagId[];
}

export async function createBoard(input: CreateBoardInput = {}): Promise<Board> {
  const now = Date.now();
  const title = cleanTitle(input.title);
  const board: Board = {
    id: newId(),
    title,
    folderId: input.folderId ?? null,
    tagIds: input.tagIds ?? [],
    favoritedAt: null,
    createdAt: now,
    updatedAt: now,
    openedAt: now,
    deletedAt: null,
    searchText: normalizeForSearch(title),
    sceneHash: 0,
    thumbnailHash: null,
    freedrawCount: 0,
  };
  await db.transaction("rw", db.boards, db.scenes, async () => {
    await db.boards.add(board);
    await db.scenes.add({ boardId: board.id, elements: [], appState: {}, viewport: null, fileIds: [] });
  });
  return board;
}

export interface SceneContent {
  elements: readonly ExcalidrawElement[];
  appState: PersistedAppState;
  files: FileRecord[];
  sceneHash: number;
}

/** Tablero nuevo a partir de contenido importado (importación de archivo, duplicado de datos externos). */
export async function createBoardFromScene(
  input: CreateBoardInput & SceneContent & { thumbnail?: Blob | null },
): Promise<Board> {
  const now = Date.now();
  const title = cleanTitle(input.title);
  const elements = input.elements.filter((element) => !element.isDeleted);
  const board: Board = {
    id: newId(),
    title,
    folderId: input.folderId ?? null,
    tagIds: input.tagIds ?? [],
    favoritedAt: null,
    createdAt: now,
    updatedAt: now,
    openedAt: 0,
    deletedAt: null,
    searchText: buildSearchText(title, elements),
    sceneHash: input.sceneHash,
    thumbnailHash: input.thumbnail ? input.sceneHash : null,
    freedrawCount: countFreedraw(elements),
  };
  const fileIds = collectFileIds(elements);
  const files = input.files.filter((file) => fileIds.includes(file.id));
  const thumbnail = input.thumbnail ? await input.thumbnail.arrayBuffer() : null;

  await db.transaction("rw", [db.boards, db.scenes, db.files, db.thumbnails], async () => {
    await db.boards.add(board);
    await db.scenes.add({ boardId: board.id, elements, appState: input.appState, viewport: null, fileIds });
    // Direccionado por contenido: un archivo existente con el mismo id tiene los mismos bytes.
    const stored = await db.files.where("id").anyOf(fileIds).primaryKeys();
    await db.files.bulkPut(files.filter((file) => !stored.includes(file.id)));
    if (thumbnail) {
      await db.thumbnails.put({
        boardId: board.id,
        data: thumbnail,
        mimeType: input.thumbnail?.type || "image/png",
        background: input.appState.viewBackgroundColor ?? "#ffffff",
        sceneHash: input.sceneHash,
        updatedAt: now,
      });
    }
  });
  return board;
}

export async function renameBoard(id: BoardId, title: string): Promise<void> {
  await db.transaction("rw", db.boards, db.scenes, async () => {
    const board = await db.boards.get(id);
    if (!board) return;
    const nextTitle = cleanTitle(title);
    const scene = await db.scenes.get(id);
    await db.boards.update(id, {
      title: nextTitle,
      searchText: buildSearchText(nextTitle, scene?.elements ?? []),
    });
  });
}

export async function setFavorite(id: BoardId, favorite: boolean): Promise<void> {
  await db.boards.update(id, { favoritedAt: favorite ? Date.now() : null });
}

export async function moveBoardToFolder(id: BoardId, folderId: FolderId | null): Promise<void> {
  await db.boards.update(id, { folderId });
}

export async function setBoardTags(id: BoardId, tagIds: TagId[]): Promise<void> {
  await db.boards.update(id, { tagIds: [...new Set(tagIds)] });
}

export async function toggleBoardTag(id: BoardId, tagId: TagId): Promise<void> {
  await db.transaction("rw", db.boards, async () => {
    const board = await db.boards.get(id);
    if (!board) return;
    const tagIds = board.tagIds.includes(tagId)
      ? board.tagIds.filter((t) => t !== tagId)
      : [...board.tagIds, tagId];
    await db.boards.update(id, { tagIds });
  });
}

export async function markOpened(id: BoardId): Promise<void> {
  await db.boards.update(id, { openedAt: Date.now() });
}

export async function duplicateBoard(id: BoardId): Promise<Board | null> {
  return db.transaction("rw", db.boards, db.scenes, db.thumbnails, async () => {
    const [board, scene, thumbnail] = await Promise.all([
      db.boards.get(id),
      db.scenes.get(id),
      db.thumbnails.get(id),
    ]);
    if (!board || !scene) return null;
    const now = Date.now();
    const title = cleanTitle(getMessages().board.copyOf(board.title));
    const copy: Board = {
      ...board,
      id: newId(),
      title,
      favoritedAt: null,
      createdAt: now,
      updatedAt: now,
      openedAt: 0,
      deletedAt: null,
      searchText: buildSearchText(title, scene.elements),
    };
    await db.boards.add(copy);
    // Los archivos se comparten por id: no hace falta copiarlos.
    await db.scenes.add({ ...scene, boardId: copy.id });
    if (thumbnail) await db.thumbnails.put({ ...thumbnail, boardId: copy.id } satisfies ThumbnailRecord);
    return copy;
  });
}

export async function trashBoard(id: BoardId): Promise<void> {
  await db.boards.update(id, { deletedAt: Date.now() });
}

export async function restoreBoard(id: BoardId): Promise<void> {
  await db.boards.update(id, { deletedAt: null });
}

/** Eliminación permanente: tablero, escena y miniatura, y luego las imágenes que ningún tablero usa. */
export async function purgeBoards(ids: readonly BoardId[]): Promise<void> {
  if (ids.length === 0) return;
  await db.transaction("rw", db.boards, db.scenes, db.thumbnails, async () => {
    await db.boards.bulkDelete([...ids]);
    await db.scenes.bulkDelete([...ids]);
    await db.thumbnails.bulkDelete([...ids]);
  });
  await collectGarbageFiles();
}

export async function emptyTrash(): Promise<number> {
  const trashed = await db.boards.filter((board) => board.deletedAt !== null).primaryKeys();
  await purgeBoards(trashed);
  return trashed.length;
}

/** Tableros en la papelera por más de TRASH_RETENTION_DAYS. Se ejecuta al iniciar la app. */
export async function purgeExpiredTrash(now = Date.now()): Promise<number> {
  const cutoff = now - days(TRASH_RETENTION_DAYS);
  const expired = await db.boards.where("deletedAt").below(cutoff).primaryKeys();
  await purgeBoards(expired);
  return expired.length;
}

export async function getSceneRecord(id: BoardId): Promise<SceneRecord | undefined> {
  return db.scenes.get(id);
}
