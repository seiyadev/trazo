import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { type FileUploadRequest, type FileUploadResponse, ROOM_GUEST_IMAGE_TYPES, type RoomLink } from "@trazo/shared";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Env } from "../config/env.js";
import { DATABASE, ENV } from "../config/tokens.js";
import type { Database } from "../db/database.js";
import { boards, elements, files, rooms } from "../db/schema/index.js";
import { FilesService } from "../files/files.service.js";
import { deriveLinkToken, linkTokenMatches, newLinkId } from "../links/link-tokens.js";
import { RoomHub, type RoomRef } from "./room-hub.js";

@Injectable()
export class RoomsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly hub: RoomHub,
    private readonly files: FilesService,
  ) {}

  async forBoard(ownerId: string, boardId: string): Promise<RoomLink | null> {
    const [row] = await this.db
      .select()
      .from(rooms)
      .where(and(eq(rooms.ownerId, ownerId), eq(rooms.boardId, boardId), isNull(rooms.revokedAt)));
    return row ? this.toLink(row) : null;
  }

  /** La sala activa del tablero o una nueva. El tablero debe estar sincronizado y vivo. */
  async create(ownerId: string, boardId: string): Promise<RoomLink> {
    return this.db.transaction(async (tx) => {
      const [board] = await tx
        .select({ id: boards.id })
        .from(boards)
        .where(and(eq(boards.ownerId, ownerId), eq(boards.id, boardId), isNull(boards.purgedAt)))
        .for("update");
      if (!board) throw new NotFoundException();
      const [existing] = await tx
        .select()
        .from(rooms)
        .where(and(eq(rooms.ownerId, ownerId), eq(rooms.boardId, boardId), isNull(rooms.revokedAt)));
      if (existing) return this.toLink(existing);
      const [created] = await tx.insert(rooms).values({ id: newLinkId(), ownerId, boardId }).returning();
      return this.toLink(created!);
    });
  }

  /** Imágenes de invitados sí o no; la sala abierta se entera al momento. */
  async setGuestImages(ownerId: string, id: string, guestImages: boolean): Promise<RoomLink> {
    const [row] = await this.db
      .update(rooms)
      .set({ guestImages })
      .where(and(eq(rooms.ownerId, ownerId), eq(rooms.id, id), isNull(rooms.revokedAt)))
      .returning();
    if (!row) throw new NotFoundException();
    this.hub.updateSettings(id, { guestImages });
    return this.toLink(row);
  }

  /** Subida de un invitado: solo con el permiso del dueño, solo imágenes y con la cuota de la sala. */
  async guestUploadUrl(room: RoomRef, request: FileUploadRequest): Promise<FileUploadResponse> {
    if (!room.guestImages) throw new ForbiddenException();
    if (!ROOM_GUEST_IMAGE_TYPES.includes(request.mimeType)) throw new BadRequestException();
    return this.files.guestUploadUrl(room.ownerId, room.id, request);
  }

  async guestCommit(room: RoomRef, fileId: string): Promise<void> {
    if (!room.guestImages) throw new ForbiddenException();
    await this.files.guestCommit(room.ownerId, room.id, fileId);
  }

  async revoke(ownerId: string, id: string): Promise<void> {
    const revoked = await this.db
      .update(rooms)
      .set({ revokedAt: new Date() })
      .where(and(eq(rooms.ownerId, ownerId), eq(rooms.id, id), isNull(rooms.revokedAt)))
      .returning({ id: rooms.id });
    if (revoked.length === 0) throw new NotFoundException();
    await this.hub.close(id, "revoked");
  }

  /**
   * Sala activa con token válido, o null. El HMAC se calcula siempre: el tiempo de respuesta no
   * dice si el id existe.
   */
  async resolve(id: string, token: string | undefined): Promise<RoomRef | null> {
    const [row] = await this.db
      .select({ id: rooms.id, ownerId: rooms.ownerId, boardId: rooms.boardId, guestImages: rooms.guestImages })
      .from(rooms)
      .innerJoin(boards, and(eq(boards.ownerId, rooms.ownerId), eq(boards.id, rooms.boardId)))
      .where(and(eq(rooms.id, id), isNull(rooms.revokedAt), isNull(boards.purgedAt)));
    const matches = linkTokenMatches(this.env.BETTER_AUTH_SECRET, "room", id, token);
    return row && matches ? row : null;
  }

  async resolveOrThrow(id: string, token: string | undefined): Promise<RoomRef> {
    const room = await this.resolve(id, token);
    if (!room) throw new NotFoundException();
    return room;
  }

  /** URL firmada de una imagen que usa la sala (en memoria o ya guardada en el tablero). */
  async fileUrl(room: RoomRef, fileId: string): Promise<string> {
    const live = this.hub.live(room.id)?.referencesFile(fileId) ?? false;
    if (!live) {
      const [used] = await this.db
        .select({ id: elements.id })
        .from(elements)
        .where(
          and(
            eq(elements.ownerId, room.ownerId),
            eq(elements.boardId, room.boardId),
            eq(elements.fileId, fileId),
            eq(elements.isDeleted, false),
          ),
        )
        .limit(1);
      if (!used) throw new NotFoundException();
    }
    const [file] = await this.db
      .select({ id: files.id })
      .from(files)
      .where(and(eq(files.ownerId, room.ownerId), eq(files.id, fileId), sql`${files.uploadedAt} is not null`));
    if (!file) throw new NotFoundException();
    return this.files.downloadUrl(room.ownerId, fileId);
  }

  private toLink(row: typeof rooms.$inferSelect): RoomLink {
    return {
      id: row.id,
      token: deriveLinkToken(this.env.BETTER_AUTH_SECRET, "room", row.id),
      createdAt: row.createdAt.getTime(),
      guestImages: row.guestImages,
    };
  }
}
