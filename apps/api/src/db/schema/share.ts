import { foreignKey, index, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { boards } from "./sync.js";

const serverTime = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

/** Enlace de solo lectura de un tablero. El token no se guarda: se deriva del id (links/link-tokens.ts). */
export const shareLinks = pgTable(
  "share_links",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    boardId: text("board_id").notNull(),
    createdAt: serverTime("created_at").notNull().defaultNow(),
    revokedAt: serverTime("revoked_at"),
    lastUsedAt: serverTime("last_used_at"),
  },
  (table) => [
    foreignKey({ columns: [table.ownerId, table.boardId], foreignColumns: [boards.ownerId, boards.id] }).onDelete("cascade"),
    index("share_links_owner_board_idx").on(table.ownerId, table.boardId),
  ],
);
