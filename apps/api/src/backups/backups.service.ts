import { Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { backupFileName, buildServerBackup, type ServerBackup, type StoredFile, type SyncElement } from "@trazo/shared";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, max } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Env } from "../config/env.js";
import { BACKUP_STORAGE, DATABASE, ENV, STORAGE } from "../config/tokens.js";
import type { Database } from "../db/database.js";
import { backups, boards, elements, files, folders, libraryItems, syncState, tags } from "../db/schema/index.js";
import { backupObjectKey, fileObjectKey, type ObjectStorage } from "../storage/storage.js";
import { boardToDto, elementToDto, folderToDto, libraryToDto, tagToDto } from "../sync/records.js";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Cada cuánto se respalda a cada usuario con datos sincronizados. */
export const BACKUP_INTERVAL_MS = 7 * DAY_MS;
/** Respaldos que se conservan por usuario (dos meses). */
export const BACKUPS_KEPT = 8;
const ZIP_MIME = "application/zip";

@Injectable()
export class BackupsService {
  private readonly logger = new Logger(BackupsService.name);

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    @Inject(STORAGE) private readonly fileStorage: ObjectStorage,
    @Inject(BACKUP_STORAGE) private readonly backupStorage: ObjectStorage,
  ) {}

  async list(ownerId: string): Promise<ServerBackup[]> {
    const rows = await this.db.select().from(backups).where(eq(backups.ownerId, ownerId)).orderBy(desc(backups.createdAt));
    return rows.map((row) => ({ id: row.id, createdAt: row.createdAt.getTime(), size: row.size, boardCount: row.boardCount }));
  }

  async downloadUrl(ownerId: string, backupId: string): Promise<string> {
    const [row] = await this.db
      .select()
      .from(backups)
      .where(and(eq(backups.ownerId, ownerId), eq(backups.id, backupId)));
    if (!row) throw new NotFoundException();
    return this.backupStorage.presignDownload(row.objectKey, backupFileName(row.createdAt.getTime()));
  }

  /**
   * Arma el zip con lo sincronizado (mismo formato que "Descargar respaldo"), lo sube al bucket
   * de respaldos y poda los más viejos. Todo en memoria: alcanza para una cuenta personal.
   */
  async create(ownerId: string, now = Date.now()): Promise<ServerBackup> {
    const zip = await this.buildZip(ownerId, now);
    const id = randomUUID();
    const objectKey = backupObjectKey(ownerId, id);
    await this.backupStorage.put(objectKey, zip.zip, ZIP_MIME);
    const createdAt = new Date(now);
    await this.db.insert(backups).values({ id, ownerId, objectKey, size: zip.zip.byteLength, boardCount: zip.boardCount, createdAt });
    await this.prune(ownerId);
    return { id, createdAt: now, size: zip.zip.byteLength, boardCount: zip.boardCount };
  }

  /** Respalda a quien le toque (hora del servidor); lo llama el mantenimiento cada hora. */
  async runDue(now = Date.now()): Promise<number> {
    const latest = this.db
      .select({ ownerId: backups.ownerId, last: max(backups.createdAt).as("last") })
      .from(backups)
      .groupBy(backups.ownerId)
      .as("latest");
    const candidates = await this.db
      .select({ userId: syncState.userId, last: latest.last })
      .from(syncState)
      .leftJoin(latest, eq(latest.ownerId, syncState.userId))
      .where(gt(syncState.rev, 0));
    let created = 0;
    for (const { userId, last } of candidates) {
      if (last && now - new Date(last).getTime() < BACKUP_INTERVAL_MS) continue;
      try {
        await this.create(userId, now);
        created += 1;
      } catch (error) {
        this.logger.error({ err: error, userId }, "weekly backup failed");
      }
    }
    return created;
  }

  private async buildZip(ownerId: string, now: number) {
    const [boardRows, elementRows, folderRows, tagRows, libraryRows] = await Promise.all([
      this.db.select().from(boards).where(and(eq(boards.ownerId, ownerId), isNull(boards.purgedAt))).orderBy(asc(boards.createdAt)),
      this.db.select().from(elements).where(and(eq(elements.ownerId, ownerId), eq(elements.isDeleted, false))),
      this.db.select().from(folders).where(eq(folders.ownerId, ownerId)),
      this.db.select().from(tags).where(eq(tags.ownerId, ownerId)),
      this.db.select().from(libraryItems).where(eq(libraryItems.ownerId, ownerId)),
    ]);
    const byBoard = new Map<string, SyncElement[]>();
    for (const row of elementRows) {
      const list = byBoard.get(row.boardId) ?? [];
      list.push(elementToDto(row));
      byBoard.set(row.boardId, list);
    }
    return buildServerBackup({
      exportedAt: now,
      origin: this.env.APP_ORIGIN,
      boards: boardRows.map(boardToDto),
      elements: byBoard,
      folders: folderRows.map(folderToDto),
      tags: tagRows.map(tagToDto),
      library: libraryRows.map(libraryToDto),
      files: await this.loadFiles(ownerId, elementRows.flatMap((row) => (row.fileId ? [row.fileId] : []))),
    });
  }

  private async loadFiles(ownerId: string, ids: string[]): Promise<Map<string, StoredFile>> {
    const loaded = new Map<string, StoredFile>();
    if (ids.length === 0) return loaded;
    const rows = await this.db
      .select()
      .from(files)
      .where(and(eq(files.ownerId, ownerId), inArray(files.id, [...new Set(ids)]), isNotNull(files.uploadedAt)));
    for (const row of rows) {
      const data = await this.fileStorage.get(fileObjectKey(ownerId, row.id));
      if (data) loaded.set(row.id, { mimeType: row.mimeType, data, createdAt: row.createdAt.getTime() });
    }
    return loaded;
  }

  private async prune(ownerId: string): Promise<void> {
    const rows = await this.db
      .select({ id: backups.id, objectKey: backups.objectKey })
      .from(backups)
      .where(eq(backups.ownerId, ownerId))
      .orderBy(desc(backups.createdAt))
      .offset(BACKUPS_KEPT);
    for (const row of rows) {
      await this.backupStorage.delete(row.objectKey);
      await this.db.delete(backups).where(eq(backups.id, row.id));
    }
  }
}
