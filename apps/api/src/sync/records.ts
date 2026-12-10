import {
  compactTombstone,
  referencedFileId,
  type SyncBoard,
  type SyncElement,
  type SyncFolder,
  type SyncLibraryItem,
  type SyncTag,
} from "@trazo/shared";
import type { boards, elements, folders, libraryItems, tags } from "../db/schema/index.js";

type BoardRow = typeof boards.$inferSelect;
type ElementRow = typeof elements.$inferSelect;
type FolderRow = typeof folders.$inferSelect;
type TagRow = typeof tags.$inferSelect;
type LibraryRow = typeof libraryItems.$inferSelect;

// Traducción entre filas de Postgres y los DTO de @trazo/shared. Puras: se prueban sin base.

export function boardToDto(row: BoardRow): SyncBoard {
  return {
    id: row.id,
    title: row.title,
    folderId: row.folderId,
    tagIds: row.tagIds,
    favoritedAt: row.favoritedAt,
    trashedAt: row.trashedAt,
    createdAt: row.createdAt,
    contentUpdatedAt: row.contentUpdatedAt,
    appState: row.appState,
    clocks: row.clocks as SyncBoard["clocks"],
  };
}

export function boardToRow(ownerId: string, board: SyncBoard, rev: number): typeof boards.$inferInsert {
  return {
    ownerId,
    id: board.id,
    title: board.title,
    folderId: board.folderId,
    tagIds: board.tagIds,
    favoritedAt: board.favoritedAt,
    trashedAt: board.trashedAt,
    createdAt: board.createdAt,
    contentUpdatedAt: board.contentUpdatedAt,
    appState: board.appState,
    clocks: board.clocks,
    rev,
  };
}

export function folderToDto(row: FolderRow): SyncFolder {
  return {
    id: row.id,
    name: row.name,
    position: row.position,
    createdAt: row.createdAt,
    clocks: row.clocks as SyncFolder["clocks"],
    deleted: row.deletedAt !== null,
  };
}

export function tagToDto(row: TagRow): SyncTag {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    createdAt: row.createdAt,
    clocks: row.clocks as SyncTag["clocks"],
    deleted: row.deletedAt !== null,
  };
}

export function libraryToDto(row: LibraryRow): SyncLibraryItem {
  return { id: row.id, data: row.data, createdAt: row.createdAt, deleted: row.deletedAt !== null };
}

export function elementToDto(row: ElementRow): SyncElement {
  return row.data as SyncElement;
}

/** Un borrado se guarda compacto: el contenido ya no hace falta para el merge. */
export function elementToRow(ownerId: string, boardId: string, element: SyncElement, rev: number): typeof elements.$inferInsert {
  const data = element.isDeleted ? compactTombstone(element) : element;
  return {
    ownerId,
    boardId,
    id: element.id,
    version: element.version,
    versionNonce: element.versionNonce,
    isDeleted: element.isDeleted,
    fileId: referencedFileId(element),
    data,
    rev,
  };
}
