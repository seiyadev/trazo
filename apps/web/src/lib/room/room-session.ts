import {
  type ClientMessage,
  type Peer,
  ROOM_POINTER_INTERVAL_MS,
  type ServerMessage,
  type SyncElement,
  WS_CLOSE,
} from "@trazo/shared";

import type { Identity } from "@/lib/room/identity";
import { chunkElements, SceneTracker } from "@/lib/room/scene-tracker";
import { ReconnectingSocket, type SocketFactory } from "@/lib/room/socket";

export type RoomPointer = Extract<ClientMessage, { type: "pointer" }>;
export type Snapshot = Extract<ServerMessage, { type: "snapshot" }>;
export type RoomEnd = "revoked" | "deleted" | "not-found" | "full";

export interface RoomHandlers {
  onSnapshot: (snapshot: Snapshot) => void;
  onElements: (elements: SyncElement[]) => void;
  onPeers: (peers: Peer[]) => void;
  onPointer: (peerId: string, pointer: RoomPointer["pointer"], button: RoomPointer["button"]) => void;
  onConnection: (connected: boolean) => void;
  onEnd: (reason: RoomEnd) => void;
}

export interface RoomSessionOptions {
  url: string;
  roomId: string;
  token: string;
  identity: Identity;
  handlers: RoomHandlers;
  createSocket?: SocketFactory;
  now?: () => number;
}

/**
 * Una conexión a una sala, sin React ni Excalidraw: manda solo lo que cambió desde la última vez
 * (y no devuelve lo que llegó de otros), limita el puntero y traduce los cierres.
 */
export class RoomSession {
  private readonly tracker = new SceneTracker();
  private readonly socket: ReconnectingSocket;
  private readonly options: RoomSessionOptions;
  private lastPointerAt = Number.NEGATIVE_INFINITY;
  private ended = false;

  constructor(options: RoomSessionOptions) {
    this.options = options;
    const { roomId, token, identity, handlers } = options;
    this.socket = new ReconnectingSocket({
      url: options.url,
      createSocket: options.createSocket,
      hello: () => ({ type: "join", roomId, token, name: identity.name, color: identity.color }),
      onConnection: handlers.onConnection,
      onMessage: (message) => this.receive(message),
      onFinalClose: (code) => this.end(closeReason(code)),
    });
  }

  /** Lo que el editor tiene ahora (también lo borrado): se manda la diferencia. Devuelve lo enviado. */
  sendScene<T extends SyncElement>(elements: readonly T[]): T[] {
    if (this.ended) return [];
    const sent: T[] = [];
    for (const chunk of chunkElements(this.tracker.changes(elements))) {
      if (!this.socket.send({ type: "elements", elements: chunk })) break;
      // Solo lo enviado cuenta como conocido: al reconectar, el snapshot decide qué falta.
      this.tracker.remember(chunk);
      sent.push(...chunk);
    }
    return sent;
  }

  /** Puntero a ROOM_POINTER_INTERVAL_MS como máximo; los clics (`down`) pasan siempre. */
  sendPointer(pointer: RoomPointer["pointer"], button: RoomPointer["button"]): void {
    const now = (this.options.now ?? Date.now)();
    if (button === "up" && now - this.lastPointerAt < ROOM_POINTER_INTERVAL_MS) return;
    if (this.socket.send({ type: "pointer", pointer, button })) this.lastPointerAt = now;
  }

  stop(): void {
    this.ended = true;
    this.socket.stop();
  }

  private receive(message: ServerMessage): void {
    const { handlers } = this.options;
    switch (message.type) {
      case "snapshot":
        this.tracker.clear();
        this.tracker.remember(message.elements);
        handlers.onSnapshot(message);
        return;
      case "elements":
        this.tracker.remember(message.elements);
        handlers.onElements(message.elements);
        return;
      case "peers":
        handlers.onPeers(message.peers);
        return;
      case "pointer":
        handlers.onPointer(message.peerId, message.pointer, message.button);
        return;
      case "closed":
        this.end(message.reason);
        return;
      case "poke":
        return;
    }
  }

  private end(reason: RoomEnd): void {
    if (this.ended) return;
    this.ended = true;
    this.socket.stop();
    this.options.handlers.onEnd(reason);
  }
}

function closeReason(code: number): RoomEnd {
  if (code === WS_CLOSE.full) return "full";
  if (code === WS_CLOSE.closed) return "revoked";
  return "not-found";
}
