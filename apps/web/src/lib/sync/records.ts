import type { SyncBoard, SyncFolder, SyncLibraryItem, SyncTag } from "@trazo/shared";

import type { Board, Folder, PersistedAppState, Tag } from "@/lib/db/types";
import type { LibraryItems } from "@/lib/excalidraw/types";

type LibraryItem = LibraryItems[number];

/** Tablero local → lo que se sincroniza (`deletedAt` local = `trashedAt`, `updatedAt` = contenido). */
export function boardToSync(board: Board, appState: PersistedAppState): SyncBoard {
  return {
    id: board.id,
    title: board.title,
    folderId: board.folderId,
    tagIds: board.tagIds,
    favoritedAt: board.favoritedAt,
    trashedAt: board.deletedAt,
    createdAt: board.createdAt,
    contentUpdatedAt: board.updatedAt,
    appState: appState as Record<string, unknown>,
    clocks: board.clocks,
  };
}

/** Campos del tablero local que vienen del sync (los locales: `openedAt`, miniatura, búsqueda). */
export function syncedBoardFields(remote: SyncBoard): Pick<
  Board,
  "title" | "folderId" | "tagIds" | "favoritedAt" | "deletedAt" | "createdAt" | "updatedAt" | "clocks"
> {
  return {
    title: remote.title,
    folderId: remote.folderId,
    tagIds: remote.tagIds,
    favoritedAt: remote.favoritedAt,
    deletedAt: remote.trashedAt,
    createdAt: remote.createdAt,
    updatedAt: remote.contentUpdatedAt,
    clocks: remote.clocks,
  };
}

export function folderToSync(folder: Folder, deleted = false): SyncFolder {
  return {
    id: folder.id,
    name: folder.name,
    position: folder.order,
    createdAt: folder.createdAt,
    clocks: folder.clocks,
    deleted,
  };
}

export function syncToFolder(remote: SyncFolder): Folder {
  return { id: remote.id, name: remote.name, order: remote.position, createdAt: remote.createdAt, clocks: remote.clocks };
}

export function tagToSync(tag: Tag, deleted = false): SyncTag {
  return { id: tag.id, name: tag.name, color: tag.color, createdAt: tag.createdAt, clocks: tag.clocks, deleted };
}

export function syncToTag(remote: SyncTag): Tag {
  return {
    id: remote.id,
    name: remote.name,
    color: remote.color as Tag["color"],
    createdAt: remote.createdAt,
    clocks: remote.clocks,
  };
}

export function libraryItemToSync(item: LibraryItem, deleted = false): SyncLibraryItem {
  return {
    id: item.id,
    data: item as unknown as Record<string, unknown>,
    createdAt: item.created ?? 0,
    deleted,
  };
}

export function syncToLibraryItem(remote: SyncLibraryItem): LibraryItem {
  return remote.data as unknown as LibraryItem;
}
