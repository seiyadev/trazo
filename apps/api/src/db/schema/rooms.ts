import { sql } from "drizzle-orm";
import { boolean, foreignKey, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { boards } from "./sync.js";

const serverTime = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

/** Sala en vivo de un tablero (una activa por tablero). El token se deriva del id, como en share_links. */
export const rooms = pgTable(
  "rooms",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    boardId: text("board_id").notNull(),
    createdAt: serverTime("created_at").notNull().defaultNow(),
    revokedAt: serverTime("revoked_at"),
    /** Los invitados pueden agregar imágenes (con cuota); apagado al crear la sala. */
    guestImages: boolean("guest_images").notNull().default(false),
  },
  (table) => [
    foreignKey({ columns: [table.ownerId, table.boardId], foreignColumns: [boards.ownerId, boards.id] }).onDelete("cascade"),
    uniqueIndex("rooms_active_board_idx").on(table.ownerId, table.boardId).where(sql`${table.revokedAt} is null`),
  ],
);
