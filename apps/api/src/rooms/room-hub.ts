import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import {
  type Presence,
  ROOM_MAX_PEERS,
  type RoomSettings,
  ROOM_PERSIST_DELAY_MS,
  ROOM_PERSIST_MAX_WAIT_MS,
  type ServerMessage,
  type SyncElement,
  type ViewportBounds,
} from "@trazo/shared";
import { type SyncChange, SyncEvents } from "../sync/sync-events.js";
import { SyncService } from "../sync/sync.service.js";
import { LiveRoom, type RoomMember } from "./live-room.js";

export interface RoomRef {
  id: string;
  ownerId: string;
  boardId: string;
  guestImages: boolean;
}

export type JoinResult = { joined: true } | { joined: false; reason: "not-found" | "full" };

interface PersistTimer {
  timer: NodeJS.Timeout;
  firstScheduledAt: number;
}

/**
 * Salas activas en memoria (una sola instancia de la API: regla 12 de AGENTS.md). Carga el tablero al
 * entrar el primero, guarda con el mismo merge y `rev` que el sync, y descarga al salir el último.
 */
@Injectable()
export class RoomHub implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RoomHub.name);
  private readonly rooms = new Map<string, LiveRoom>();
  private readonly loading = new Map<string, Promise<LiveRoom | null>>();
  private readonly timers = new Map<string, PersistTimer>();
  /** Guardados en curso: el apagado los espera antes de cerrar la base. */
  private readonly saving = new Set<Promise<void>>();
  private stopListening: (() => void) | null = null;

  constructor(
    private readonly sync: SyncService,
    private readonly events: SyncEvents,
  ) {}

  onModuleInit(): void {
    this.stopListening = this.events.on((change) => this.onSyncChange(change));
  }

  onModuleDestroy(): void {
    this.stopListening?.();
  }

  /** Guarda lo pendiente de todas las salas y espera los guardados en curso (apagado). */
  async flushAll(): Promise<void> {
    await Promise.all([...this.rooms.values()].map((room) => this.flush(room)));
    await Promise.all([...this.saving]);
  }

  live(roomId: string): LiveRoom | undefined {
    return this.rooms.get(roomId);
  }

  async join(ref: RoomRef, member: RoomMember): Promise<JoinResult> {
    const room = await this.getOrLoad(ref);
    if (!room) return { joined: false, reason: "not-found" };
    if (room.members.size >= ROOM_MAX_PEERS) return { joined: false, reason: "full" };
    room.add(member);
    member.send(room.snapshotFor(member));
    room.broadcast({ type: "peers", peers: room.peers() }, member);
    return { joined: true };
  }

  async leave(roomId: string, member: RoomMember): Promise<void> {
    const room = this.rooms.get(roomId);
    if (!room?.remove(member)) return;
    room.broadcast({ type: "peers", peers: room.peers() });
    if (room.members.size === 0) await this.unload(room);
  }

  receiveElements(roomId: string, member: RoomMember, elements: SyncElement[]): void {
    const room = this.rooms.get(roomId);
    if (!room?.members.has(member)) return;
    if (room.applyFromMember(member, elements).length) this.schedulePersist(room);
  }

  relay(roomId: string, from: RoomMember, message: ServerMessage): void {
    this.roomOf(roomId, from)?.broadcast(message, from);
  }

  updateSettings(roomId: string, settings: RoomSettings): void {
    this.rooms.get(roomId)?.updateSettings(settings);
  }

  updatePresence(roomId: string, member: RoomMember, presence: Presence): void {
    this.roomOf(roomId, member)?.setPresence(member, presence);
  }

  follow(roomId: string, member: RoomMember, peerId: string | null): void {
    this.roomOf(roomId, member)?.follow(member, peerId);
  }

  relayViewport(roomId: string, member: RoomMember, bounds: ViewportBounds): void {
    this.roomOf(roomId, member)?.relayViewport(member, bounds);
  }

  /** Revocar o borrar el tablero: guarda lo pendiente, avisa y cierra todas las conexiones. */
  async close(roomId: string, reason: "revoked" | "deleted"): Promise<void> {
    const room = this.rooms.get(roomId);
    if (!room) return;
    await this.flush(room);
    room.broadcast({ type: "closed", reason });
    for (const member of room.members) member.close();
    room.members.clear();
    this.forget(room);
  }

  /** La sala de un miembro que sigue dentro (un mensaje tardío tras salir no hace nada). */
  private roomOf(roomId: string, member: RoomMember): LiveRoom | undefined {
    const room = this.rooms.get(roomId);
    return room?.members.has(member) ? room : undefined;
  }

  private async getOrLoad(ref: RoomRef): Promise<LiveRoom | null> {
    const live = this.rooms.get(ref.id);
    if (live) return live;
    let pending = this.loading.get(ref.id);
    if (!pending) {
      pending = this.load(ref).finally(() => this.loading.delete(ref.id));
      this.loading.set(ref.id, pending);
    }
    return pending;
  }

  private async load(ref: RoomRef): Promise<LiveRoom | null> {
    const stored = await this.sync.loadBoard(ref.ownerId, ref.boardId);
    if (!stored) return null;
    const room = new LiveRoom(
      {
        id: ref.id,
        ownerId: ref.ownerId,
        boardId: ref.boardId,
        title: stored.board.title,
        appState: stored.board.appState,
        settings: { guestImages: ref.guestImages },
      },
      stored.elements,
    );
    this.rooms.set(ref.id, room);
    return room;
  }

  private async unload(room: LiveRoom): Promise<void> {
    await this.flush(room);
    // Alguien entró mientras se guardaba: la sala sigue viva.
    if (room.members.size === 0) this.forget(room);
  }

  private forget(room: LiveRoom): void {
    this.clearTimer(room.id);
    if (this.rooms.get(room.id) === room) this.rooms.delete(room.id);
  }

  private onSyncChange(change: SyncChange): void {
    for (const room of this.rooms.values()) {
      if (room.info.ownerId !== change.ownerId) continue;
      if (change.purged.includes(room.info.boardId)) {
        void this.close(room.id, "deleted");
        continue;
      }
      if (change.roomId === room.id) continue;
      const scene = change.scenes.find((candidate) => candidate.boardId === room.info.boardId);
      if (scene) room.applyFromServer(scene.elements);
    }
  }

  /** Guarda con retraso (agrupa trazos) pero sin pasar de ROOM_PERSIST_MAX_WAIT_MS. */
  private schedulePersist(room: LiveRoom): void {
    const now = Date.now();
    const existing = this.timers.get(room.id);
    const firstScheduledAt = existing?.firstScheduledAt ?? now;
    if (existing) clearTimeout(existing.timer);
    const delay = Math.max(0, Math.min(ROOM_PERSIST_DELAY_MS, firstScheduledAt + ROOM_PERSIST_MAX_WAIT_MS - now));
    const timer = setTimeout(() => void this.flush(room), delay);
    timer.unref();
    this.timers.set(room.id, { timer, firstScheduledAt });
  }

  private clearTimer(roomId: string): void {
    const existing = this.timers.get(roomId);
    if (existing) clearTimeout(existing.timer);
    this.timers.delete(roomId);
  }

  private flush(room: LiveRoom): Promise<void> {
    this.clearTimer(room.id);
    if (!room.hasPending()) return Promise.resolve();
    const saving = this.save(room, room.takePending()).finally(() => this.saving.delete(saving));
    this.saving.add(saving);
    return saving;
  }

  private async save(room: LiveRoom, batch: SyncElement[]): Promise<void> {
    try {
      await this.sync.applyRoomElements(room.info.ownerId, room.info.boardId, batch, room.id);
    } catch (error) {
      this.logger.error({ err: error, roomId: room.id }, "room persist failed");
      room.restorePending(batch);
      if (this.rooms.has(room.id)) this.schedulePersist(room);
    }
  }
}
