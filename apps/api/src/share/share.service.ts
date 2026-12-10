import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { compareElementOrder, type SharedBoard, type ShareLink } from "@trazo/shared";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Env } from "../config/env.js";
import { DATABASE, ENV, STORAGE } from "../config/tokens.js";
import type { Database } from "../db/database.js";
import { boards, elements, files, shareLinks } from "../db/schema/index.js";
import { deriveLinkToken, linkTokenMatches, newLinkId } from "../links/link-tokens.js";
import { fileObjectKey, type ObjectStorage } from "../storage/storage.js";
import { elementToDto } from "../sync/records.js";

/** `last_used_at` es orientativo: se escribe como mucho una vez por hora, no en cada sondeo. */
const LAST_USED_RESOLUTION_MS = 60 * 60 * 1000;

interface ResolvedShare {
  ownerId: string;
  boardId: string;
  title: string;
  appState: Record<string, unknown>;
  boardRev: number;
  lastUsedAt: Date | null;
}

@Injectable()
export class ShareService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    @Inject(STORAGE) private readonly storage: ObjectStorage,
  ) {}

  /** El enlace activo del tablero (uno por tablero), o null. */
  async forBoard(ownerId: string, boardId: string): Promise<ShareLink | null> {
    const [row] = await this.db
      .select()
      .from(shareLinks)
      .where(and(eq(shareLinks.ownerId, ownerId), eq(shareLinks.boardId, boardId), isNull(shareLinks.revokedAt)));
    return row ? this.toLink(row) : null;
  }

  /** Devuelve el enlace activo o crea uno. El tablero debe estar sincronizado (y no borrado). */
  async create(ownerId: string, boardId: string): Promise<ShareLink> {
    return this.db.transaction(async (tx) => {
      const [board] = await tx
        .select({ id: boards.id })
        .from(boards)
        .where(and(eq(boards.ownerId, ownerId), eq(boards.id, boardId), isNull(boards.purgedAt)))
        .for("update");
      if (!board) throw new NotFoundException();
      const [existing] = await tx
        .select()
        .from(shareLinks)
        .where(and(eq(shareLinks.ownerId, ownerId), eq(shareLinks.boardId, boardId), isNull(shareLinks.revokedAt)));
      if (existing) return this.toLink(existing);
      const [created] = await tx.insert(shareLinks).values({ id: newLinkId(), ownerId, boardId }).returning();
      return this.toLink(created!);
    });
  }

  async revoke(ownerId: string, id: string): Promise<void> {
    const revoked = await this.db
      .update(shareLinks)
      .set({ revokedAt: new Date() })
      .where(and(eq(shareLinks.ownerId, ownerId), eq(shareLinks.id, id), isNull(shareLinks.revokedAt)))
      .returning({ id: shareLinks.id });
    if (revoked.length === 0) throw new NotFoundException();
  }

  /**
   * ETag del tablero compartido: el mayor `rev` entre el tablero y sus elementos. Cambia con
   * cualquier edición que llegue por sync, así el visor sondea sin bajar el tablero entero.
   */
  async etag(id: string, token: string | undefined): Promise<{ share: ResolvedShare; etag: string }> {
    const share = await this.resolve(id, token);
    const [row] = await this.db
      .select({ rev: sql<number>`coalesce(max(${elements.rev}), 0)`.mapWith(Number) })
      .from(elements)
      .where(and(eq(elements.ownerId, share.ownerId), eq(elements.boardId, share.boardId)));
    return { share, etag: `"${Math.max(share.boardRev, row?.rev ?? 0)}"` };
  }

  async read(share: ResolvedShare): Promise<SharedBoard> {
    await this.touch(share);
    const rows = await this.db
      .select()
      .from(elements)
      .where(and(eq(elements.ownerId, share.ownerId), eq(elements.boardId, share.boardId), eq(elements.isDeleted, false)));
    return {
      title: share.title,
      appState: share.appState,
      elements: rows.map(elementToDto).sort(compareElementOrder),
    };
  }

  /** URL firmada de una imagen, solo si un elemento visible de este tablero la usa. */
  async fileUrl(id: string, token: string | undefined, fileId: string): Promise<string> {
    const share = await this.resolve(id, token);
    const [file] = await this.db
      .select({ id: files.id })
      .from(files)
      .innerJoin(
        elements,
        and(eq(elements.ownerId, files.ownerId), eq(elements.fileId, files.id), eq(elements.boardId, share.boardId), eq(elements.isDeleted, false)),
      )
      .where(and(eq(files.ownerId, share.ownerId), eq(files.id, fileId), sql`${files.uploadedAt} is not null`))
      .limit(1);
    if (!file) throw new NotFoundException();
    return this.storage.presignDownload(fileObjectKey(share.ownerId, fileId));
  }

  /**
   * Un enlace vale si existe, no fue revocado, el token coincide y el tablero sigue vivo (ni en la
   * papelera ni borrado). Cualquier fallo es el mismo 404: no revela si el id existe.
   */
  private async resolve(id: string, token: string | undefined): Promise<ResolvedShare> {
    const [row] = await this.db
      .select({
        ownerId: shareLinks.ownerId,
        boardId: shareLinks.boardId,
        lastUsedAt: shareLinks.lastUsedAt,
        title: boards.title,
        appState: boards.appState,
        boardRev: boards.rev,
      })
      .from(shareLinks)
      .innerJoin(boards, and(eq(boards.ownerId, shareLinks.ownerId), eq(boards.id, shareLinks.boardId)))
      .where(and(eq(shareLinks.id, id), isNull(shareLinks.revokedAt), isNull(boards.purgedAt), isNull(boards.trashedAt)));
    const secret = this.env.BETTER_AUTH_SECRET;
    // El HMAC se calcula aunque no haya fila: el tiempo de respuesta no distingue los dos casos.
    const matches = linkTokenMatches(secret, "share", id, token);
    if (!row || !matches) throw new NotFoundException();
    return row;
  }

  private async touch(share: ResolvedShare): Promise<void> {
    const now = Date.now();
    if (share.lastUsedAt && now - share.lastUsedAt.getTime() < LAST_USED_RESOLUTION_MS) return;
    await this.db
      .update(shareLinks)
      .set({ lastUsedAt: new Date(now) })
      .where(and(eq(shareLinks.ownerId, share.ownerId), eq(shareLinks.boardId, share.boardId), isNull(shareLinks.revokedAt)));
  }

  private toLink(row: typeof shareLinks.$inferSelect): ShareLink {
    return {
      id: row.id,
      token: deriveLinkToken(this.env.BETTER_AUTH_SECRET, "share", row.id),
      createdAt: row.createdAt.getTime(),
      lastUsedAt: row.lastUsedAt?.getTime() ?? null,
    };
  }
}
