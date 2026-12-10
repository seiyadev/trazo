import { ConflictException, Inject, Injectable, NotFoundException, PayloadTooLargeException } from "@nestjs/common";
import { type FileUploadRequest, type FileUploadResponse, ROOM_GUEST_MAX_BYTES, ROOM_GUEST_MAX_FILES } from "@trazo/shared";
import { and, eq, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { DATABASE, STORAGE } from "../config/tokens.js";
import type { Database } from "../db/database.js";
import { boards, elements, files } from "../db/schema/index.js";
import { fileObjectKey, type ObjectStorage } from "../storage/storage.js";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Gracia antes de borrar una imagen huérfana: un deshacer o un dispositivo atrasado la puede revivir. */
export const ORPHAN_GRACE_MS = 7 * DAY_MS;
/** Bytes que subió un invitado: si nada los usa, no se guardan una semana. */
export const GUEST_ORPHAN_GRACE_MS = DAY_MS;
/** Subidas que nunca se confirmaron. */
const ABANDONED_UPLOAD_MS = DAY_MS;

type FileRow = typeof files.$inferSelect;

@Injectable()
export class FilesService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(STORAGE) private readonly storage: ObjectStorage,
  ) {}

  /**
   * Subida del dueño. Si la imagen ya está pero la subió un invitado, el dueño sube sus propios
   * bytes: un invitado nunca decide qué hay detrás de un id de imagen del dueño. `room_id` se
   * conserva: la imagen sigue contando para la cuota de la sala aunque el dueño la adopte.
   */
  async uploadUrl(ownerId: string, request: FileUploadRequest): Promise<FileUploadResponse> {
    const existing = await this.find(ownerId, request.id);
    if (existing?.uploadedAt && !existing.guestUpload) return { exists: true };
    const row = { ownerId, id: request.id, mimeType: request.mimeType, size: request.size, guestUpload: false, uploadedAt: null };
    await this.db.insert(files).values(row).onConflictDoUpdate({ target: [files.ownerId, files.id], set: row });
    return this.presign(ownerId, request);
  }

  /**
   * Subida de un invitado por la sala `roomId`: no toca lo que el dueño subió o está subiendo
   * (409) y respeta la cuota de la sala (413). Las imágenes quedan como del dueño.
   */
  async guestUploadUrl(ownerId: string, roomId: string, request: FileUploadRequest): Promise<FileUploadResponse> {
    const exists = await this.db.transaction(async (tx) => {
      // Un candado por sala: dos invitados a la vez no se saltan la cuota.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${roomId}))`);
      const [existing] = await tx
        .select()
        .from(files)
        .where(and(eq(files.ownerId, ownerId), eq(files.id, request.id)));
      if (existing?.uploadedAt) return true;
      if (existing && !existing.guestUpload) throw new ConflictException();
      const [usage] = await tx
        .select({ count: sql<number>`count(*)::int`, bytes: sql<number>`coalesce(sum(${files.size}), 0)::int` })
        .from(files)
        .where(and(eq(files.ownerId, ownerId), eq(files.roomId, roomId), ne(files.id, request.id)));
      if (usage!.count >= ROOM_GUEST_MAX_FILES || usage!.bytes + request.size > ROOM_GUEST_MAX_BYTES) {
        throw new PayloadTooLargeException();
      }
      const row = { ownerId, id: request.id, mimeType: request.mimeType, size: request.size, roomId, guestUpload: true };
      await tx.insert(files).values(row).onConflictDoUpdate({ target: [files.ownerId, files.id], set: row });
      return false;
    });
    return exists ? { exists: true } : this.presign(ownerId, request);
  }

  /** Confirma la subida del dueño solo si el objeto existe con el tamaño declarado. */
  async commit(ownerId: string, fileId: string): Promise<void> {
    const row = await this.find(ownerId, fileId);
    if (!row) throw new NotFoundException();
    await this.confirm(row);
  }

  /** Un invitado solo confirma lo que subió por su sala. */
  async guestCommit(ownerId: string, roomId: string, fileId: string): Promise<void> {
    const row = await this.find(ownerId, fileId);
    if (!row?.guestUpload || row.roomId !== roomId) throw new NotFoundException();
    await this.confirm(row);
  }

  private async find(ownerId: string, fileId: string): Promise<FileRow | undefined> {
    const [row] = await this.db
      .select()
      .from(files)
      .where(and(eq(files.ownerId, ownerId), eq(files.id, fileId)));
    return row;
  }

  private async presign(ownerId: string, request: FileUploadRequest): Promise<FileUploadResponse> {
    const upload = await this.storage.presignUpload(fileObjectKey(ownerId, request.id), request.mimeType, request.size);
    return { exists: false, ...upload };
  }

  private async confirm(row: FileRow): Promise<void> {
    const { ownerId, id: fileId } = row;
    if (row.uploadedAt) return;
    const size = await this.storage.sizeOf(fileObjectKey(ownerId, fileId));
    if (size !== row.size) throw new ConflictException();
    await this.db
      .update(files)
      .set({ uploadedAt: new Date(), orphanedAt: null })
      .where(and(eq(files.ownerId, ownerId), eq(files.id, fileId)));
  }

  async downloadUrl(ownerId: string, fileId: string): Promise<string> {
    const [row] = await this.db
      .select({ uploadedAt: files.uploadedAt })
      .from(files)
      .where(and(eq(files.ownerId, ownerId), eq(files.id, fileId)));
    if (!row?.uploadedAt) throw new NotFoundException();
    return this.storage.presignDownload(fileObjectKey(ownerId, fileId));
  }

  /**
   * GC del servidor: marca huérfanas las imágenes sin elemento visible en un tablero vivo,
   * revive las que volvieron a usarse y borra las huérfanas vencidas (revisadas de nuevo).
   */
  async collectGarbage(now: number): Promise<number> {
    const referenced = sql`exists (
      select 1 from ${elements} e join ${boards} b on b.owner_id = e.owner_id and b.id = e.board_id
      where e.owner_id = ${files.ownerId} and e.file_id = ${files.id} and not e.is_deleted and b.purged_at is null
    )`;
    await this.db
      .update(files)
      .set({ orphanedAt: new Date(now) })
      .where(and(isNotNull(files.uploadedAt), isNull(files.orphanedAt), sql`not ${referenced}`));
    await this.db.update(files).set({ orphanedAt: null }).where(and(isNotNull(files.orphanedAt), referenced));

    const graceOver = or(
      and(eq(files.guestUpload, false), lt(files.orphanedAt, new Date(now - ORPHAN_GRACE_MS))),
      and(eq(files.guestUpload, true), lt(files.orphanedAt, new Date(now - GUEST_ORPHAN_GRACE_MS))),
    );
    const expired = await this.db
      .select({ ownerId: files.ownerId, id: files.id })
      .from(files)
      .where(and(isNotNull(files.orphanedAt), graceOver, sql`not ${referenced}`));
    for (const file of expired) {
      await this.storage.delete(fileObjectKey(file.ownerId, file.id));
      await this.db.delete(files).where(and(eq(files.ownerId, file.ownerId), eq(files.id, file.id)));
    }
    await this.db
      .delete(files)
      .where(and(isNull(files.uploadedAt), lt(files.createdAt, new Date(now - ABANDONED_UPLOAD_MS))));
    return expired.length;
  }
}
