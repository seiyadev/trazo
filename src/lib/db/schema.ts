import Dexie, { type EntityTable } from "dexie";

import type {
  Board,
  FileRecord,
  Folder,
  MetaRecord,
  SceneRecord,
  Tag,
  ThumbnailRecord,
} from "@/lib/db/types";

export type TrazoDB = Dexie & {
  boards: EntityTable<Board, "id">;
  scenes: EntityTable<SceneRecord, "boardId">;
  files: EntityTable<FileRecord, "id">;
  thumbnails: EntityTable<ThumbnailRecord, "boardId">;
  folders: EntityTable<Folder, "id">;
  tags: EntityTable<Tag, "id">;
  meta: EntityTable<MetaRecord, "key">;
};

export const DB_NAME = "trazo";

export function createDb(name = DB_NAME): TrazoDB {
  const db = new Dexie(name) as TrazoDB;

  // v1. Never edit a shipped version: add db.version(2) with an upgrade().
  db.version(1).stores({
    boards: "id, folderId, *tagIds, updatedAt, openedAt, favoritedAt, deletedAt",
    scenes: "boardId",
    files: "id, lastRetrieved",
    thumbnails: "boardId",
    folders: "id, order",
    tags: "id",
    meta: "key",
  });

  return db;
}

export const db = createDb();
