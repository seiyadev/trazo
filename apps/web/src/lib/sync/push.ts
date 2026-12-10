import {
  compactTombstone,
  elementWins,
  PUSH_MAX_BYTES,
  type PurgeRequest,
  type PushRequest,
  type PushResponse,
  type ScenePush,
  type SyncBoard,
  type SyncElement,
  type SyncFolder,
  type SyncLibraryItem,
  type SyncTag,
} from "@trazo/shared";

import { loadLibraryItems } from "@/lib/db/meta";
import { mergeElementsIntoScene, sceneTables } from "@/lib/db/scenes";
import { db } from "@/lib/db/schema";
import type { OutboxRecord, SyncShadowRecord } from "@/lib/db/types";
import { publish } from "@/lib/sync/channel";
import { enqueue, outboxKey, parseOutboxKey } from "@/lib/sync/local-writes";
import { boardToSync, folderToSync, libraryItemToSync, tagToSync } from "@/lib/sync/records";
import type { SyncTransport } from "@/lib/sync/transport";

/** Margen bajo el tope del servidor (el cuerpo lleva más que los elementos). */
const BATCH_BYTES = Math.floor(PUSH_MAX_BYTES * 0.8);
/**
 * Lo que cabe en un fetch `keepalive` (los navegadores limitan a 64 KiB lo pendiente por página),
 * con margen para las cabeceras.
 */
export const KEEPALIVE_MAX_BYTES = 60 * 1024;
const encoder = new TextEncoder();
const sizeOf = (value: unknown) => encoder.encode(JSON.stringify(value)).byteLength;

type ShadowEntry = SyncShadowRecord["elements"][string];

export interface PushBatch {
  body: Omit<PushRequest, "epoch">;
  /** Entradas del outbox incluidas, con el `seq` leído: se borran solo si no cambiaron. */
  acks: Map<string, number>;
}

interface Unit {
  body: Partial<Omit<PushRequest, "epoch">>;
  acks: [string, number][];
}

const emptyBody = (): PushBatch["body"] => ({ boards: [], folders: [], tags: [], library: [], scenes: [], purges: [] });

function shadowLoses(element: SyncElement, shadow: ShadowEntry | undefined): boolean {
  if (!shadow) return true;
  return elementWins(element, { version: shadow[0], versionNonce: shadow[1] });
}

/** Elementos y lápidas que el servidor no tiene (según el shadow), partidos por tamaño. */
async function sceneUnits(boardId: string, board: SyncBoard, ack: [string, number][]): Promise<Unit[]> {
  const [scene, tombstones, shadow] = await Promise.all([
    db.scenes.get(boardId),
    db.tombstones.where("boardId").equals(boardId).toArray(),
    db.syncShadow.get(boardId),
  ]);
  const known = shadow?.elements ?? {};
  const candidates = [
    ...((scene?.elements ?? []) as unknown as SyncElement[]),
    ...tombstones.map((record) => compactTombstone(record.element)),
  ];
  const delta = candidates.filter((element) => shadowLoses(element, known[element.id]));

  // El tablero viaja con su escena: el servidor descarta elementos de tableros que no conoce.
  const units: Unit[] = [];
  let chunk: SyncElement[] = [];
  let bytes = 0;
  const flush = () => {
    units.push({ body: { boards: [board], scenes: [{ boardId, elements: chunk }] }, acks: [] });
    chunk = [];
    bytes = 0;
  };
  for (const element of delta) {
    const size = sizeOf(element);
    if (chunk.length && bytes + size > BATCH_BYTES) flush();
    chunk.push(element);
    bytes += size;
  }
  flush();
  // El ack va con el último trozo: si un trozo anterior falla, la escena entera se reintenta.
  units[units.length - 1]!.acks = ack;
  return units;
}

async function boardDto(id: string): Promise<SyncBoard | null> {
  const board = await db.boards.get(id);
  if (!board) return null;
  const scene = await db.scenes.get(id);
  return boardToSync(board, scene?.appState ?? {});
}

/** Arma los pushes a partir del outbox (sin `file:`, que van por otro camino). */
export async function buildPushBatches(): Promise<PushBatch[]> {
  const entries = (await db.outbox.toArray()).filter((entry) => parseOutboxKey(entry.key).kind !== "file");
  const byKey = new Map(entries.map((entry) => [entry.key, entry]));
  const library = new Map((await loadLibraryItems()).map((item) => [item.id, item]));
  const units: Unit[] = [];
  const handledBoards = new Set<string>();

  for (const entry of entries) {
    const { kind, id } = parseOutboxKey(entry.key);
    const ack: [string, number] = [entry.key, entry.seq];
    if (kind === "scene" || kind === "board") {
      if (handledBoards.has(id)) continue;
      handledBoards.add(id);
      const boardEntry = byKey.get(outboxKey("board", id));
      const sceneEntry = byKey.get(outboxKey("scene", id));
      const acks = [boardEntry, sceneEntry].filter((e): e is OutboxRecord => !!e).map((e): [string, number] => [e.key, e.seq]);
      const dto = await boardDto(id);
      if (!dto) {
        const purge = boardEntry?.deleted && boardEntry.trashedClock ? [{ boardId: id, trashedClock: boardEntry.trashedClock }] : [];
        units.push({ body: { purges: purge satisfies PurgeRequest[] }, acks });
      } else if (sceneEntry) {
        units.push(...(await sceneUnits(id, dto, acks)));
      } else {
        units.push({ body: { boards: [dto] }, acks });
      }
    } else if (kind === "folder") {
      const folder = await db.folders.get(id);
      const dto = folder ? folderToSync(folder) : (entry.snapshot as SyncFolder | undefined);
      units.push({ body: { folders: dto ? [dto] : [] }, acks: [ack] });
    } else if (kind === "tag") {
      const tag = await db.tags.get(id);
      const dto = tag ? tagToSync(tag) : (entry.snapshot as SyncTag | undefined);
      units.push({ body: { tags: dto ? [dto] : [] }, acks: [ack] });
    } else if (kind === "library") {
      const item = library.get(id);
      const dto = item ? libraryItemToSync(item) : (entry.snapshot as SyncLibraryItem | undefined);
      units.push({ body: { library: dto ? [dto] : [] }, acks: [ack] });
    }
  }
  return packUnits(units);
}

function packUnits(units: Unit[]): PushBatch[] {
  const batches: PushBatch[] = [];
  let current: PushBatch = { body: emptyBody(), acks: new Map() };
  let bytes = 0;
  const isEmpty = (batch: PushBatch) => batch.acks.size === 0 && Object.values(batch.body).every((list) => list.length === 0);
  for (const unit of units) {
    const size = sizeOf(unit.body);
    if (!isEmpty(current) && bytes + size > BATCH_BYTES) {
      batches.push(current);
      current = { body: emptyBody(), acks: new Map() };
      bytes = 0;
    }
    for (const [key, list] of Object.entries(unit.body) as [keyof PushBatch["body"], unknown[]][]) {
      (current.body[key] as unknown[]).push(...list);
    }
    for (const [key, seq] of unit.acks) current.acks.set(key, seq);
    bytes += size;
  }
  if (!isEmpty(current)) batches.push(current);
  return batches;
}

/** El shadow solo avanza: una confirmación vieja no puede bajarlo. */
export function raiseShadow(shadow: Record<string, ShadowEntry>, elements: readonly SyncElement[]): void {
  for (const element of elements) {
    if (shadowLoses(element, shadow[element.id])) shadow[element.id] = [element.version, element.versionNonce];
  }
}

export async function raiseShadowFor(boardId: string, elements: readonly SyncElement[]): Promise<void> {
  if (elements.length === 0) return;
  const record = (await db.syncShadow.get(boardId)) ?? { boardId, elements: {} };
  raiseShadow(record.elements, elements);
  await db.syncShadow.put(record);
}

/** Lo que el servidor confirmó: outbox, shadow, lápidas y las versiones que ganaron allá. */
export async function acknowledgePush(batch: PushBatch, response: PushResponse): Promise<string[]> {
  const changedBoards: string[] = [];
  await db.transaction("rw", [...sceneTables(), db.syncShadow, db.files], async () => {
    for (const [key, seq] of batch.acks) {
      const entry = await db.outbox.get(key);
      if (entry?.seq === seq) await db.outbox.delete(key);
    }
    const now = Date.now();
    for (const scene of batch.body.scenes as ScenePush[]) {
      await raiseShadowFor(scene.boardId, scene.elements);
      for (const element of scene.elements.filter((e) => e.isDeleted)) {
        const stored = await db.tombstones.get([scene.boardId, element.id]);
        if (stored && stored.element.version === element.version && stored.element.versionNonce === element.versionNonce) {
          await db.tombstones.update([scene.boardId, element.id], { ackedAt: now });
        }
      }
    }
    for (const [boardId, elements] of Object.entries(response.rejected)) {
      const board = await db.boards.get(boardId);
      if (!board) continue;
      await raiseShadowFor(boardId, elements);
      const result = await mergeElementsIntoScene(board, elements, { fromServer: true });
      if (result.changed) changedBoards.push(boardId);
    }
    for (const fileId of response.missingFileIds) {
      if (await db.files.get(fileId)) await enqueue("file", fileId);
    }
  });
  for (const boardId of changedBoards) publish({ type: "scene-changed", boardId });
  return changedBoards;
}

/**
 * Sube todo lo pendiente. Devuelve el epoch que informó el servidor (o null si no hubo push).
 * `final`: la página se oculta o se cierra; los lotes pequeños van con `keepalive` para llegar
 * aunque la página muera antes de la respuesta (el outbox queda y el siguiente push lo repite).
 */
export async function pushPending(transport: SyncTransport, epoch: string | null, { final = false } = {}): Promise<string | null> {
  let serverEpoch: string | null = null;
  for (const batch of await buildPushBatches()) {
    const body = { epoch, ...batch.body };
    const response = await transport.push(body, { keepalive: final && sizeOf(body) <= KEEPALIVE_MAX_BYTES });
    serverEpoch = response.epoch;
    // Un epoch distinto es un servidor restaurado: lo resuelve el motor con una resincronización.
    if (epoch && response.epoch !== epoch) return response.epoch;
    await acknowledgePush(batch, response);
  }
  return serverEpoch;
}
