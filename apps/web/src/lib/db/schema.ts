import { BOARD_FIELDS, FOLDER_FIELDS, TAG_FIELDS } from "@trazo/shared";
import Dexie, { type EntityTable } from "dexie";

import type {
  Board,
  FileRecord,
  Folder,
  MetaRecord,
  OutboxRecord,
  SceneRecord,
  SyncShadowRecord,
  Tag,
  ThumbnailRecord,
  TombstoneRecord,
} from "@/lib/db/types";
import { legacyClocks } from "@/lib/sync/legacy-clocks";

export type TrazoDB = Dexie & {
  boards: EntityTable<Board, "id">;
  scenes: EntityTable<SceneRecord, "boardId">;
  files: EntityTable<FileRecord, "id">;
  thumbnails: EntityTable<ThumbnailRecord, "boardId">;
  folders: EntityTable<Folder, "id">;
  tags: EntityTable<Tag, "id">;
  meta: EntityTable<MetaRecord, "key">;
  tombstones: Dexie.Table<TombstoneRecord, [string, string]>;
  outbox: EntityTable<OutboxRecord, "key">;
  syncShadow: EntityTable<SyncShadowRecord, "boardId">;
};

export const DB_NAME = "trazo";

export function createDb(name = DB_NAME): TrazoDB {
  const db = new Dexie(name) as TrazoDB;

  // v1. Nunca editar una versión publicada: agregar db.version(2) con un upgrade().
  db.version(1).stores({
    boards: "id, folderId, *tagIds, updatedAt, openedAt, favoritedAt, deletedAt",
    scenes: "boardId",
    files: "id, lastRetrieved",
    thumbnails: "boardId",
    folders: "id, order",
    tags: "id",
    meta: "key",
  });

  // v2: sincronización entre dispositivos. Relojes por campo, lápidas de
  // elementos, outbox y shadow. Las escenas siguen guardando solo elementos visibles.
  db.version(2)
    .stores({
      tombstones: "[boardId+id], boardId",
      outbox: "key, seq",
      syncShadow: "boardId",
    })
    .upgrade(async (tx) => {
      await tx.table<Board>("boards").toCollection().modify((board) => {
        board.clocks = legacyClocks(BOARD_FIELDS, board.updatedAt);
      });
      await tx.table<Folder>("folders").toCollection().modify((folder) => {
        folder.clocks = legacyClocks(FOLDER_FIELDS, folder.createdAt);
      });
      await tx.table<Tag>("tags").toCollection().modify((tag) => {
        tag.clocks = legacyClocks(TAG_FIELDS, tag.createdAt);
      });
    });

  // v3: miniaturas en tema claro y oscuro. Las anteriores solo traen la clara: se borran y el
  // dashboard (o el editor al abrir el tablero) las vuelve a renderizar.
  db.version(3)
    .stores({})
    .upgrade(async (tx) => {
      await tx.table("thumbnails").clear();
      await tx.table<Board>("boards").toCollection().modify((board) => {
        board.thumbnailHash = null;
      });
    });

  return db;
}

export const db = createDb();
