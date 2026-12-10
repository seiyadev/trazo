import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";

// Convenciones (docs/backend.md): las fechas que vienen del cliente son bigint en ms (las
// mismas que guarda IndexedDB); las del servidor, timestamptz. `rev` es el contador por
// usuario que usa el pull. Todo se llave por owner_id: los ids vienen de los clientes.

const ms = (name: string) => bigint(name, { mode: "number" });
const rev = () => bigint("rev", { mode: "number" }).notNull();
const ownerId = () =>
  text("owner_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });
const serverTime = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const syncState = pgTable("sync_state", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  rev: bigint("rev", { mode: "number" }).notNull().default(0),
  /** Cambia si la base se restaura o reinicia: obliga a los clientes a resincronizar. */
  epoch: text("epoch").notNull(),
});

export const boards = pgTable(
  "boards",
  {
    ownerId: ownerId(),
    id: text("id").notNull(),
    title: text("title").notNull(),
    folderId: text("folder_id"),
    tagIds: text("tag_ids").array().notNull().default(sql`'{}'::text[]`),
    favoritedAt: ms("favorited_at"),
    trashedAt: ms("trashed_at"),
    createdAt: ms("created_at").notNull(),
    contentUpdatedAt: ms("content_updated_at").notNull(),
    appState: jsonb("app_state").$type<Record<string, unknown>>().notNull().default({}),
    clocks: jsonb("clocks").$type<Record<string, string>>().notNull(),
    purgedAt: serverTime("purged_at"),
    rev: rev(),
  },
  (table) => [primaryKey({ columns: [table.ownerId, table.id] }), index("boards_owner_rev_idx").on(table.ownerId, table.rev)],
);

export const elements = pgTable(
  "elements",
  {
    ownerId: ownerId(),
    boardId: text("board_id").notNull(),
    id: text("id").notNull(),
    version: integer("version").notNull(),
    versionNonce: bigint("version_nonce", { mode: "number" }).notNull(),
    isDeleted: boolean("is_deleted").notNull(),
    fileId: text("file_id"),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    rev: rev(),
  },
  (table) => [
    primaryKey({ columns: [table.ownerId, table.boardId, table.id] }),
    foreignKey({ columns: [table.ownerId, table.boardId], foreignColumns: [boards.ownerId, boards.id] }).onDelete("cascade"),
    index("elements_owner_rev_idx").on(table.ownerId, table.rev),
    index("elements_owner_file_idx").on(table.ownerId, table.fileId).where(sql`${table.fileId} is not null`),
  ],
);

export const folders = pgTable(
  "folders",
  {
    ownerId: ownerId(),
    id: text("id").notNull(),
    name: text("name").notNull(),
    position: doublePrecision("position").notNull(),
    createdAt: ms("created_at").notNull(),
    clocks: jsonb("clocks").$type<Record<string, string>>().notNull(),
    deletedAt: serverTime("deleted_at"),
    rev: rev(),
  },
  (table) => [primaryKey({ columns: [table.ownerId, table.id] }), index("folders_owner_rev_idx").on(table.ownerId, table.rev)],
);

export const tags = pgTable(
  "tags",
  {
    ownerId: ownerId(),
    id: text("id").notNull(),
    name: text("name").notNull(),
    color: text("color").notNull(),
    createdAt: ms("created_at").notNull(),
    clocks: jsonb("clocks").$type<Record<string, string>>().notNull(),
    deletedAt: serverTime("deleted_at"),
    rev: rev(),
  },
  (table) => [primaryKey({ columns: [table.ownerId, table.id] }), index("tags_owner_rev_idx").on(table.ownerId, table.rev)],
);

export const libraryItems = pgTable(
  "library_items",
  {
    ownerId: ownerId(),
    id: text("id").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    createdAt: ms("created_at").notNull(),
    deletedAt: serverTime("deleted_at"),
    rev: rev(),
  },
  (table) => [primaryKey({ columns: [table.ownerId, table.id] }), index("library_owner_rev_idx").on(table.ownerId, table.rev)],
);

export const files = pgTable(
  "files",
  {
    ownerId: ownerId(),
    id: text("id").notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size").notNull(),
    createdAt: serverTime("created_at").notNull().defaultNow(),
    /** null hasta que el cliente confirma la subida y el servidor verifica el objeto. */
    uploadedAt: serverTime("uploaded_at"),
    /** Desde cuándo ningún elemento visible la usa; el GC la borra tras el periodo de gracia. */
    orphanedAt: serverTime("orphaned_at"),
    /** Sala por la que entró (un invitado la agregó): cuenta para la cuota de esa sala. */
    roomId: text("room_id"),
    /** Los bytes los subió un invitado: el dueño los reemplaza al subir la misma imagen; sin uso, se borran en 24 h. */
    guestUpload: boolean("guest_upload").notNull().default(false),
  },
  (table) => [primaryKey({ columns: [table.ownerId, table.id] })],
);
