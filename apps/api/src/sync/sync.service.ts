import { Inject, Injectable } from "@nestjs/common";
import {
  elementWins,
  INITIAL_CLOCK,
  mergeBoards,
  mergeElementMaps,
  mergeFolders,
  mergeTags,
  PULL_PAGE_ROWS,
  type PullQuery,
  type PullResponse,
  type PushRequest,
  type PushResponse,
  receive,
  referencedFileId,
  sameRecord,
  sameVersion,
  type ScenePush,
  type Stamp,
  stampOf,
  type SyncBoard,
  type SyncElement,
  latestUpdate,
  tick,
} from "@trazo/shared";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { and, arrayContains, asc, eq, gt, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { DATABASE } from "../config/tokens.js";
import type { Database } from "../db/database.js";
import { boards, elements, files, folders, libraryItems, shareLinks, syncState, tags } from "../db/schema/index.js";
import { boardToDto, boardToRow, elementToDto, elementToRow, folderToDto, libraryToDto, tagToDto } from "./records.js";
import { type SyncChange, SyncEvents } from "./sync-events.js";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Executor = Database | Tx;

/** Postgres admite ~65k parámetros por consulta: los lotes grandes se parten. */
const CHUNK = 500;
const SERVER_DEVICE = "server";

function chunks<T>(items: readonly T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Sello del servidor que gana al que había (cascadas de carpetas y etiquetas). */
export function stampAfter(previous: Stamp | undefined, now: number): Stamp {
  const state = previous ? receive(INITIAL_CLOCK, previous, now) : INITIAL_CLOCK;
  return stampOf(tick(state, now), SERVER_DEVICE);
}

@Injectable()
export class SyncService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly events: SyncEvents,
  ) {}

  /**
   * Aplica un push en una transacción. `update sync_state … returning rev` bloquea la fila
   * del usuario: sus escritores se serializan y cada push recibe un `rev` propio.
   */
  async push(ownerId: string, request: PushRequest): Promise<PushResponse> {
    const change: SyncChange = { ownerId, rev: 0, scenes: [], purged: [] };
    const response = await this.db.transaction(async (tx) => {
      const { rev, epoch } = await this.nextRev(tx, ownerId);
      change.rev = rev;
      const now = Date.now();
      for (const folder of request.folders) await this.pushFolder(tx, ownerId, folder, rev, now);
      for (const tag of request.tags) await this.pushTag(tx, ownerId, tag, rev, now);
      for (const board of request.boards) await this.pushBoard(tx, ownerId, board, rev);
      for (const item of request.library) await this.pushLibraryItem(tx, ownerId, item, rev);

      const rejected: Record<string, SyncElement[]> = {};
      const referenced = new Set<string>();
      for (const scene of request.scenes) {
        const result = await this.pushScene(tx, ownerId, scene, rev);
        if (result.rejected.length) rejected[scene.boardId] = result.rejected;
        if (result.winners.length) change.scenes.push({ boardId: scene.boardId, elements: result.winners });
        for (const fileId of result.fileIds) referenced.add(fileId);
      }
      for (const purge of request.purges) {
        if (await this.purgeIfStillTrashed(tx, ownerId, purge.boardId, purge.trashedClock, rev)) change.purged.push(purge.boardId);
      }

      return { epoch, rev, rejected, missingFileIds: await this.missingFiles(tx, ownerId, [...referenced]) };
    });
    this.events.emit(change);
    return response;
  }

  /**
   * Cambios que llegan de una sala en vivo: mismo merge y mismo `rev` por usuario que un push,
   * así los demás dispositivos del dueño los reciben con su pull.
   */
  async applyRoomElements(ownerId: string, boardId: string, incoming: SyncElement[], roomId: string): Promise<number | null> {
    if (incoming.length === 0) return null;
    const change: SyncChange = { ownerId, rev: 0, scenes: [], purged: [], roomId };
    await this.db.transaction(async (tx) => {
      const { rev } = await this.nextRev(tx, ownerId);
      change.rev = rev;
      const result = await this.pushScene(tx, ownerId, { boardId, elements: incoming }, rev);
      if (result.winners.length) change.scenes.push({ boardId, elements: result.winners });
    });
    this.events.emit(change);
    return change.rev;
  }

  /** Elementos guardados de un tablero vivo (también los borrados: la sala los necesita para el merge). */
  async loadBoard(ownerId: string, boardId: string) {
    const [board] = await this.db
      .select()
      .from(boards)
      .where(and(eq(boards.ownerId, ownerId), eq(boards.id, boardId), isNull(boards.purgedAt)));
    if (!board) return null;
    const rows = await this.db.select().from(elements).where(and(eq(elements.ownerId, ownerId), eq(elements.boardId, boardId)));
    return { board: boardToDto(board), elements: rows.map(elementToDto) };
  }

  async pull(ownerId: string, query: PullQuery): Promise<PullResponse> {
    const state = await this.currentState(ownerId);
    const reset = query.epoch !== undefined && query.epoch !== state.epoch;
    const since = reset ? 0 : query.since;
    const upTo = await this.pageEnd(ownerId, since, query.limit);
    const empty = { epoch: state.epoch, reset, boards: [], folders: [], tags: [], library: [], elements: {}, purged: [] };
    // Sin filas nuevas el cursor puede saltar al `rev` confirmado: todo lo anterior ya era visible.
    if (upTo === null) return { ...empty, rev: reset ? state.rev : Math.max(since, state.rev), more: false };

    const inPage = (table: { ownerId: AnyPgColumn; rev: AnyPgColumn }) =>
      and(eq(table.ownerId, ownerId), gt(table.rev, since), lte(table.rev, upTo));

    const [boardRows, elementRows, folderRows, tagRows, libraryRows] = await Promise.all([
      this.db.select().from(boards).where(inPage(boards)),
      this.db.select().from(elements).where(inPage(elements)),
      this.db.select().from(folders).where(inPage(folders)),
      this.db.select().from(tags).where(inPage(tags)),
      this.db.select().from(libraryItems).where(inPage(libraryItems)),
    ]);

    const elementsByBoard: Record<string, SyncElement[]> = {};
    for (const row of elementRows) (elementsByBoard[row.boardId] ??= []).push(elementToDto(row));

    // Todo tablero con elementos en la página viaja con ella: el cliente necesita su fila.
    const included = new Set(boardRows.map((row) => row.id));
    const referencedBoards = Object.keys(elementsByBoard).filter((id) => !included.has(id));
    const extraBoards = referencedBoards.length
      ? await this.db
          .select()
          .from(boards)
          .where(and(eq(boards.ownerId, ownerId), inArray(boards.id, referencedBoards), isNull(boards.purgedAt)))
      : [];

    const live = [...boardRows, ...extraBoards].filter((row) => row.purgedAt === null);
    return {
      epoch: state.epoch,
      reset,
      rev: upTo,
      boards: live.map(boardToDto),
      folders: folderRows.map(folderToDto),
      tags: tagRows.map(tagToDto),
      library: libraryRows.map(libraryToDto),
      elements: elementsByBoard,
      purged: boardRows.filter((row) => row.purgedAt !== null).map((row) => row.id),
      more: await this.hasRowsAfter(ownerId, upTo),
    };
  }

  /** Papelera vencida con hora del servidor: borrado definitivo con un `rev` nuevo. */
  async expireTrash(now: number, retentionMs: number): Promise<number> {
    const expired = await this.db
      .select({ ownerId: boards.ownerId, id: boards.id })
      .from(boards)
      .where(and(isNotNull(boards.trashedAt), lte(boards.trashedAt, now - retentionMs), isNull(boards.purgedAt)));
    for (const board of expired) {
      const rev = await this.db.transaction(async (tx) => {
        const next = await this.nextRev(tx, board.ownerId);
        await this.purgeBoard(tx, board.ownerId, board.id, next.rev);
        return next.rev;
      });
      this.events.emit({ ownerId: board.ownerId, rev, scenes: [], purged: [board.id] });
    }
    return expired.length;
  }

  private async nextRev(tx: Tx, ownerId: string): Promise<{ rev: number; epoch: string }> {
    const [row] = await tx
      .insert(syncState)
      .values({ userId: ownerId, rev: 1, epoch: randomUUID() })
      .onConflictDoUpdate({ target: syncState.userId, set: { rev: sql`${syncState.rev} + 1` } })
      .returning({ rev: syncState.rev, epoch: syncState.epoch });
    return row!;
  }

  private async currentState(ownerId: string): Promise<{ rev: number; epoch: string }> {
    await this.db.insert(syncState).values({ userId: ownerId, rev: 0, epoch: randomUUID() }).onConflictDoNothing();
    const [row] = await this.db.select({ rev: syncState.rev, epoch: syncState.epoch }).from(syncState).where(eq(syncState.userId, ownerId));
    return row!;
  }

  /**
   * Elige el último `rev` de la página: junta los `rev` más bajos de cada tabla hasta llenar
   * `limit` filas. Luego se lee todo `(since, fin]`, así una página nunca parte un `rev`.
   */
  private async pageEnd(ownerId: string, since: number, limit: number): Promise<number | null> {
    const revsOf = async (table: typeof boards | typeof elements | typeof folders | typeof tags | typeof libraryItems) =>
      (
        await this.db
          .select({ rev: table.rev })
          .from(table)
          .where(and(eq(table.ownerId, ownerId), gt(table.rev, since)))
          .orderBy(asc(table.rev))
          .limit(limit)
      ).map((row) => row.rev);
    const revs = (await Promise.all([boards, elements, folders, tags, libraryItems].map(revsOf))).flat().sort((a, b) => a - b);
    if (revs.length === 0) return null;
    return revs[Math.min(limit, PULL_PAGE_ROWS, revs.length) - 1]!;
  }

  private async hasRowsAfter(ownerId: string, rev: number): Promise<boolean> {
    for (const table of [boards, elements, folders, tags, libraryItems]) {
      const [row] = await this.db
        .select({ rev: table.rev })
        .from(table)
        .where(and(eq(table.ownerId, ownerId), gt(table.rev, rev)))
        .limit(1);
      if (row) return true;
    }
    return false;
  }

  private async pushBoard(tx: Tx, ownerId: string, incoming: SyncBoard, rev: number): Promise<void> {
    const [existing] = await tx
      .select()
      .from(boards)
      .where(and(eq(boards.ownerId, ownerId), eq(boards.id, incoming.id)))
      .for("update");
    if (existing?.purgedAt) return;
    const merged = existing ? mergeBoards(boardToDto(existing), incoming) : incoming;
    if (existing && sameRecord(boardToDto(existing), merged)) return;
    const row = boardToRow(ownerId, merged, rev);
    await tx.insert(boards).values(row).onConflictDoUpdate({ target: [boards.ownerId, boards.id], set: row });
  }

  private async pushFolder(tx: Tx, ownerId: string, incoming: PushRequest["folders"][number], rev: number, now: number) {
    const [existing] = await tx
      .select()
      .from(folders)
      .where(and(eq(folders.ownerId, ownerId), eq(folders.id, incoming.id)))
      .for("update");
    const before = existing ? folderToDto(existing) : null;
    const merged = before ? mergeFolders(before, incoming) : incoming;
    if (before && sameRecord(before, merged)) return;
    const row = {
      ownerId,
      id: merged.id,
      name: merged.name,
      position: merged.position,
      createdAt: merged.createdAt,
      clocks: merged.clocks,
      deletedAt: merged.deleted ? (existing?.deletedAt ?? new Date(now)) : null,
      rev,
    };
    await tx.insert(folders).values(row).onConflictDoUpdate({ target: [folders.ownerId, folders.id], set: row });
    if (merged.deleted && !before?.deleted) await this.detachFolder(tx, ownerId, merged.id, rev, now);
  }

  private async pushTag(tx: Tx, ownerId: string, incoming: PushRequest["tags"][number], rev: number, now: number) {
    const [existing] = await tx
      .select()
      .from(tags)
      .where(and(eq(tags.ownerId, ownerId), eq(tags.id, incoming.id)))
      .for("update");
    const before = existing ? tagToDto(existing) : null;
    const merged = before ? mergeTags(before, incoming) : incoming;
    if (before && sameRecord(before, merged)) return;
    const row = {
      ownerId,
      id: merged.id,
      name: merged.name,
      color: merged.color,
      createdAt: merged.createdAt,
      clocks: merged.clocks,
      deletedAt: merged.deleted ? (existing?.deletedAt ?? new Date(now)) : null,
      rev,
    };
    await tx.insert(tags).values(row).onConflictDoUpdate({ target: [tags.ownerId, tags.id], set: row });
    if (merged.deleted && !before?.deleted) await this.removeTag(tx, ownerId, merged.id, rev, now);
  }

  /** Borrar una carpeta saca sus tableros a "sin carpeta" en la misma transacción. */
  private async detachFolder(tx: Tx, ownerId: string, folderId: string, rev: number, now: number) {
    const rows = await tx
      .select()
      .from(boards)
      .where(and(eq(boards.ownerId, ownerId), eq(boards.folderId, folderId), isNull(boards.purgedAt)))
      .for("update");
    for (const row of rows) {
      const clocks = { ...row.clocks, folderId: stampAfter(row.clocks.folderId, now) };
      await tx.update(boards).set({ folderId: null, clocks, rev }).where(and(eq(boards.ownerId, ownerId), eq(boards.id, row.id)));
    }
  }

  private async removeTag(tx: Tx, ownerId: string, tagId: string, rev: number, now: number) {
    const rows = await tx
      .select()
      .from(boards)
      .where(and(eq(boards.ownerId, ownerId), arrayContains(boards.tagIds, [tagId]), isNull(boards.purgedAt)))
      .for("update");
    for (const row of rows) {
      const clocks = { ...row.clocks, tagIds: stampAfter(row.clocks.tagIds, now) };
      await tx
        .update(boards)
        .set({ tagIds: row.tagIds.filter((id) => id !== tagId), clocks, rev })
        .where(and(eq(boards.ownerId, ownerId), eq(boards.id, row.id)));
    }
  }

  private async pushLibraryItem(tx: Tx, ownerId: string, incoming: PushRequest["library"][number], rev: number) {
    const [existing] = await tx
      .select()
      .from(libraryItems)
      .where(and(eq(libraryItems.ownerId, ownerId), eq(libraryItems.id, incoming.id)))
      .for("update");
    if (existing && (existing.deletedAt !== null || !incoming.deleted)) return;
    const row = {
      ownerId,
      id: incoming.id,
      data: existing?.data ?? incoming.data,
      createdAt: existing?.createdAt ?? incoming.createdAt,
      deletedAt: incoming.deleted ? new Date() : null,
      rev,
    };
    await tx.insert(libraryItems).values(row).onConflictDoUpdate({ target: [libraryItems.ownerId, libraryItems.id], set: row });
  }

  /**
   * Merge por elemento con la regla de Excalidraw. Lo que pierde contra el servidor vuelve
   * en `rejected` para que el cliente adopte la versión ganadora.
   */
  private async pushScene(tx: Tx, ownerId: string, scene: ScenePush, rev: number) {
    const [board] = await tx
      .select()
      .from(boards)
      .where(and(eq(boards.ownerId, ownerId), eq(boards.id, scene.boardId)))
      .for("update");
    if (!board || board.purgedAt) return { rejected: [], winners: [], fileIds: [] };

    const incoming = [...mergeElementMaps(new Map(), scene.elements).merged.values()];
    const stored = new Map<string, SyncElement>();
    for (const ids of chunks(incoming.map((element) => element.id))) {
      const rows = await tx
        .select()
        .from(elements)
        .where(and(eq(elements.ownerId, ownerId), eq(elements.boardId, scene.boardId), inArray(elements.id, ids)))
        .for("update");
      for (const row of rows) stored.set(row.id, elementToDto(row));
    }

    const winners: SyncElement[] = [];
    const rejected: SyncElement[] = [];
    for (const element of incoming) {
      const current = stored.get(element.id);
      if (elementWins(element, current)) winners.push(element);
      else if (current && !sameVersion(element, current)) rejected.push(current);
    }

    for (const batch of chunks(winners)) {
      const rows = batch.map((element) => elementToRow(ownerId, scene.boardId, element, rev));
      await tx
        .insert(elements)
        .values(rows)
        .onConflictDoUpdate({
          target: [elements.ownerId, elements.boardId, elements.id],
          set: {
            version: sql`excluded.version`,
            versionNonce: sql`excluded.version_nonce`,
            isDeleted: sql`excluded.is_deleted`,
            fileId: sql`excluded.file_id`,
            data: sql`excluded.data`,
            rev: sql`excluded.rev`,
          },
        });
    }

    const contentUpdatedAt = latestUpdate(winners, board.contentUpdatedAt);
    if (contentUpdatedAt !== board.contentUpdatedAt) {
      await tx.update(boards).set({ contentUpdatedAt, rev }).where(and(eq(boards.ownerId, ownerId), eq(boards.id, scene.boardId)));
    }
    const fileIds = winners.map(referencedFileId).filter((id): id is string => id !== null);
    return { rejected, winners, fileIds };
  }

  /** Solo si el tablero sigue en la papelera con el sello que vio el cliente (no se restauró). */
  private async purgeIfStillTrashed(tx: Tx, ownerId: string, boardId: string, trashedClock: Stamp, rev: number): Promise<boolean> {
    const [board] = await tx
      .select()
      .from(boards)
      .where(and(eq(boards.ownerId, ownerId), eq(boards.id, boardId)))
      .for("update");
    if (!board || board.purgedAt || board.trashedAt === null) return false;
    if (board.clocks.trashedAt !== trashedClock) return false;
    await this.purgeBoard(tx, ownerId, boardId, rev);
    return true;
  }

  private async purgeBoard(tx: Executor, ownerId: string, boardId: string, rev: number) {
    await tx.delete(elements).where(and(eq(elements.ownerId, ownerId), eq(elements.boardId, boardId)));
    await tx.delete(shareLinks).where(and(eq(shareLinks.ownerId, ownerId), eq(shareLinks.boardId, boardId)));
    // La fila queda como lápida (purged_at + rev) para que el pull avise a los demás dispositivos.
    await tx
      .update(boards)
      .set({ purgedAt: new Date(), rev, title: "", appState: {}, tagIds: [], folderId: null })
      .where(and(eq(boards.ownerId, ownerId), eq(boards.id, boardId)));
  }

  private async missingFiles(tx: Tx, ownerId: string, fileIds: string[]): Promise<string[]> {
    if (fileIds.length === 0) return [];
    const unique = [...new Set(fileIds)];
    const uploaded = new Set<string>();
    for (const ids of chunks(unique)) {
      const rows = await tx
        .select({ id: files.id })
        .from(files)
        .where(and(eq(files.ownerId, ownerId), inArray(files.id, ids), isNotNull(files.uploadedAt)));
      for (const row of rows) uploaded.add(row.id);
    }
    return unique.filter((id) => !uploaded.has(id));
  }
}
