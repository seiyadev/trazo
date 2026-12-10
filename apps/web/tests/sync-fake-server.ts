import {
  compactTombstone,
  elementWins,
  mergeBoards,
  mergeFolders,
  mergeTags,
  type PullResponse,
  type PushRequest,
  type PushResponse,
  referencedFileId,
  sameVersion,
  type SyncBoard,
  type SyncElement,
  type SyncFolder,
  type SyncLibraryItem,
  type SyncTag,
} from "@trazo/shared";

import { AppError, type AppErrorCode } from "@/lib/errors";
import type { PushOptions, SyncTransport } from "@/lib/sync/transport";

interface Row<T> {
  value: T;
  rev: number;
}

/**
 * Servidor de sync en memoria para las pruebas del motor: mismas reglas de merge que la API
 * (cubierta por sus propias pruebas sobre PGlite), sin paginación.
 */
export class FakeSyncServer implements SyncTransport {
  epoch = "epoch-1";
  rev = 0;
  boards = new Map<string, Row<SyncBoard>>();
  purged = new Map<string, number>();
  elements = new Map<string, Map<string, Row<SyncElement>>>();
  folders = new Map<string, Row<SyncFolder>>();
  tags = new Map<string, Row<SyncTag>>();
  library = new Map<string, Row<SyncLibraryItem>>();
  files = new Map<string, { mimeType: string; data: ArrayBuffer }>();
  pushes: PushRequest[] = [];
  /** `keepalive` de cada push, en el mismo orden que `pushes`. */
  keepalive: boolean[] = [];
  offline = false;
  /** Imágenes cuyo PUT falla, con el código que lo hace fallar. */
  failPuts = new Map<string, AppErrorCode>();

  private check() {
    if (this.offline) throw new AppError("network/offline");
  }

  async push(body: PushRequest, options?: PushOptions): Promise<PushResponse> {
    this.check();
    this.pushes.push(structuredClone(body));
    this.keepalive.push(options?.keepalive ?? false);
    const rev = ++this.rev;
    for (const folder of body.folders) {
      const current = this.folders.get(folder.id)?.value;
      this.folders.set(folder.id, { value: current ? mergeFolders(current, folder) : folder, rev });
    }
    for (const tag of body.tags) {
      const current = this.tags.get(tag.id)?.value;
      this.tags.set(tag.id, { value: current ? mergeTags(current, tag) : tag, rev });
    }
    for (const board of body.boards) {
      if (this.purged.has(board.id)) continue;
      const current = this.boards.get(board.id)?.value;
      this.boards.set(board.id, { value: current ? mergeBoards(current, board) : board, rev });
    }
    for (const item of body.library) {
      const current = this.library.get(item.id)?.value;
      if (current && (current.deleted || !item.deleted)) continue;
      this.library.set(item.id, { value: item, rev });
    }
    const rejected: Record<string, SyncElement[]> = {};
    const referenced = new Set<string>();
    for (const scene of body.scenes) {
      if (!this.boards.has(scene.boardId)) continue;
      const stored = this.elements.get(scene.boardId) ?? new Map<string, Row<SyncElement>>();
      this.elements.set(scene.boardId, stored);
      for (const element of scene.elements) {
        const current = stored.get(element.id)?.value;
        if (elementWins(element, current)) {
          stored.set(element.id, { value: element.isDeleted ? compactTombstone(element) : element, rev });
          const fileId = referencedFileId(element);
          if (fileId) referenced.add(fileId);
        } else if (current && !sameVersion(element, current)) {
          (rejected[scene.boardId] ??= []).push(current);
        }
      }
    }
    for (const purge of body.purges) {
      const board = this.boards.get(purge.boardId)?.value;
      if (!board || board.trashedAt === null || board.clocks.trashedAt !== purge.trashedClock) continue;
      this.boards.delete(purge.boardId);
      this.elements.delete(purge.boardId);
      this.purged.set(purge.boardId, rev);
    }
    return { epoch: this.epoch, rev, rejected, missingFileIds: [...referenced].filter((id) => !this.files.has(id)) };
  }

  async pull({ epoch, since }: { epoch: string | null; since: number }): Promise<PullResponse> {
    this.check();
    const reset = epoch !== null && epoch !== this.epoch;
    const from = reset ? 0 : since;
    const after = <T>(rows: Iterable<Row<T>>) => [...rows].filter((row) => row.rev > from).map((row) => row.value);
    const elements: Record<string, SyncElement[]> = {};
    for (const [boardId, rows] of this.elements) {
      const changed = after(rows.values());
      if (changed.length) elements[boardId] = changed;
    }
    const boards = after(this.boards.values());
    for (const boardId of Object.keys(elements)) {
      const board = this.boards.get(boardId)!.value;
      if (!boards.some((b) => b.id === boardId)) boards.push(board);
    }
    return {
      epoch: this.epoch,
      rev: this.rev,
      reset,
      boards,
      folders: after(this.folders.values()),
      tags: after(this.tags.values()),
      library: after(this.library.values()),
      elements,
      purged: [...this.purged].filter(([, rev]) => rev > from).map(([id]) => id),
      more: false,
    };
  }

  async requestUpload({ id }: { id: string }) {
    this.check();
    if (this.files.has(id)) return { exists: true as const };
    return { exists: false as const, url: `memory://${id}`, headers: {} };
  }

  async putObject(url: string, _headers: Record<string, string>, data: ArrayBuffer) {
    this.check();
    const id = url.slice("memory://".length);
    const failure = this.failPuts.get(id);
    if (failure) throw new AppError(failure);
    this.files.set(id, { mimeType: "image/png", data });
  }

  async commitFile() {
    this.check();
  }

  async downloadFile(id: string) {
    this.check();
    return this.files.get(id) ?? null;
  }

  /** Lo que haría otro dispositivo: un push con su propio contenido. */
  remotePush(partial: Partial<PushRequest>) {
    return this.push({ epoch: this.epoch, boards: [], folders: [], tags: [], library: [], scenes: [], purges: [], ...partial });
  }

  elementOf(boardId: string, id: string) {
    return this.elements.get(boardId)?.get(id)?.value;
  }
}
