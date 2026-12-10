import {
  type Peer,
  ROOM_NAMESPACE,
  ROOM_POINTER_INTERVAL_MS,
  ROOM_SCENE_INTERVAL_MS,
  type RoomAuth,
  type RoomEndReason,
  type RoomPointerMessage,
  type ServerMessage,
  type SyncElement,
} from "@trazo/shared";

import type { Identity } from "@/lib/room/identity";
import { chunkElements, SceneTracker } from "@/lib/room/scene-tracker";
import { connectSocket, onServerMessage, type RealtimeSocket, SERVER_DISCONNECT, type SocketFactory } from "@/lib/room/socket";

export type RoomPointer = RoomPointerMessage;
export type Snapshot = Extract<ServerMessage, { type: "snapshot" }>;
export type RoomEnd = RoomEndReason;

export interface RoomHandlers {
  onSnapshot: (snapshot: Snapshot) => void;
  onElements: (elements: SyncElement[]) => void;
  onPeers: (peers: Peer[]) => void;
  onPointer: (peerId: string, pointer: RoomPointer["pointer"], button: RoomPointer["button"]) => void;
  onConnection: (connected: boolean) => void;
  /** Elementos que salieron hacia la sala (sus imágenes se suben aparte). */
  onSent: (elements: SyncElement[]) => void;
  onEnd: (reason: RoomEnd) => void;
}

export interface RoomSessionOptions {
  roomId: string;
  token: string;
  identity: Identity;
  handlers: RoomHandlers;
  createSocket?: SocketFactory;
  now?: () => number;
}

/**
 * Una conexión a una sala, sin React ni Excalidraw: manda solo lo que cambió desde la última vez
 * (y no devuelve lo que llegó de otros), limita escena y puntero y traduce cómo terminó.
 */
export class RoomSession {
  private readonly tracker = new SceneTracker();
  private readonly socket: RealtimeSocket;
  private readonly options: RoomSessionOptions;
  private lastPointerAt = Number.NEGATIVE_INFINITY;
  /** Llegó el snapshot de esta conexión: lo enviado desde ahora cuenta como conocido. */
  private joined = false;
  private ended = false;
  /** Escena más reciente pedida mientras corre el intervalo. */
  private queuedScene: readonly SyncElement[] | null = null;
  private sceneTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: RoomSessionOptions) {
    this.options = options;
    const { roomId, token, identity, handlers } = options;
    const auth: RoomAuth = { roomId, token, name: identity.name, color: identity.color };
    const socket = (options.createSocket ?? connectSocket)(ROOM_NAMESPACE, auth);
    this.socket = socket;
    socket.on("connect", () => handlers.onConnection(true));
    socket.on("disconnect", (reason) => {
      this.joined = false;
      if (reason === SERVER_DISCONNECT) this.end("not-found");
      else if (!this.ended) handlers.onConnection(false);
    });
    socket.on("connect_error", () => {
      // Rechazo del servidor (token, sala): reintentar no cambiaría la respuesta.
      if (!socket.active) this.end("not-found");
      else handlers.onConnection(false);
    });
    onServerMessage(socket, (message) => this.receive(message));
  }

  /**
   * Lo que el editor tiene ahora (también lo borrado): se manda la diferencia, como mucho cada
   * ROOM_SCENE_INTERVAL_MS y siempre con lo último (un trazo cambia en cada cuadro).
   */
  sendScene(elements: readonly SyncElement[]): void {
    if (this.ended) return;
    this.queuedScene = elements;
    if (!this.sceneTimer) this.flushScene();
  }

  /** Puntero a ROOM_POINTER_INTERVAL_MS como máximo; los clics (`down`) pasan siempre. */
  sendPointer(pointer: RoomPointer["pointer"], button: RoomPointer["button"]): void {
    if (!this.joined) return;
    const now = (this.options.now ?? Date.now)();
    if (button === "up" && now - this.lastPointerAt < ROOM_POINTER_INTERVAL_MS) return;
    this.socket.volatile.emit("pointer", { pointer, button });
    this.lastPointerAt = now;
  }

  stop(): void {
    this.ended = true;
    this.clearSceneTimer();
    this.socket.disconnect();
  }

  private flushScene(): void {
    const elements = this.queuedScene;
    this.queuedScene = null;
    this.sceneTimer = null;
    // Sin conexión nada cuenta como enviado: al volver, el snapshot dice qué falta.
    if (!elements || !this.joined || !this.socket.connected) return;
    const sent: SyncElement[] = [];
    for (const chunk of chunkElements(this.tracker.changes(elements))) {
      this.socket.emit("elements", { elements: chunk });
      this.tracker.remember(chunk);
      sent.push(...chunk);
    }
    if (!sent.length) return;
    this.options.handlers.onSent(sent);
    this.sceneTimer = setTimeout(() => this.flushScene(), ROOM_SCENE_INTERVAL_MS);
  }

  private receive(message: ServerMessage): void {
    const { handlers } = this.options;
    switch (message.type) {
      case "snapshot":
        this.tracker.clear();
        this.tracker.remember(message.elements);
        this.joined = true;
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
    this.stop();
    this.options.handlers.onEnd(reason);
  }

  private clearSceneTimer(): void {
    if (this.sceneTimer) clearTimeout(this.sceneTimer);
    this.sceneTimer = null;
    this.queuedScene = null;
  }
}
