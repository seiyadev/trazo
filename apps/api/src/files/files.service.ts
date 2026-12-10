import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { FileUploadRequest, FileUploadResponse } from "@trazo/shared";
import { and, eq, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { DATABASE, STORAGE } from "../config/tokens.js";
import type { Database } from "../db/database.js";
import { boards, elements, files } from "../db/schema/index.js";
import { fileObjectKey, type ObjectStorage } from "../storage/storage.js";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Gracia antes de borrar una imagen huérfana: un deshacer o un dispositivo atrasado la puede revivir. */
export const ORPHAN_GRACE_MS = 7 * DAY_MS;
/** Subidas que nunca se confirmaron. */
const ABANDONED_UPLOAD_MS = DAY_MS;

@Injectable()
export class FilesService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(STORAGE) private readonly storage: ObjectStorage,
  ) {}

  async uploadUrl(ownerId: string, request: FileUploadRequest): Promise<FileUploadResponse> {
    const [existing] = await this.db
      .select()
      .from(files)
      .where(and(eq(files.ownerId, ownerId), eq(files.id, request.id)));
    if (existing?.uploadedAt) return { exists: true };
    const row = { ownerId, id: request.id, mimeType: request.mimeType, size: request.size };
    await this.db.insert(files).values(row).onConflictDoUpdate({ target: [files.ownerId, files.id], set: row });
    const upload = await this.storage.presignUpload(fileObjectKey(ownerId, request.id), request.mimeType, request.size);
    return { exists: false, ...upload };
  }

  /** Confirma la subida solo si el objeto existe con el tamaño declarado. */
  async commit(ownerId: string, fileId: string): Promise<void> {
    const [row] = await this.db
      .select()
      .from(files)
      .where(and(eq(files.ownerId, ownerId), eq(files.id, fileId)));
    if (!row) throw new NotFoundException();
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

    const expired = await this.db
      .select({ ownerId: files.ownerId, id: files.id })
      .from(files)
      .where(and(isNotNull(files.orphanedAt), lt(files.orphanedAt, new Date(now - ORPHAN_GRACE_MS)), sql`not ${referenced}`));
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
