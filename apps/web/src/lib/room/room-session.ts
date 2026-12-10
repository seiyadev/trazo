import {
  type Peer,
  type Presence,
  ROOM_NAMESPACE,
  ROOM_POINTER_INTERVAL_MS,
  ROOM_PRESENCE_INTERVAL_MS,
  ROOM_SCENE_INTERVAL_MS,
  ROOM_VIEWPORT_INTERVAL_MS,
  type RoomAuth,
  type RoomEndReason,
  type RoomPointerMessage,
  type RoomSettings,
  type ServerMessage,
  type SyncElement,
  type ViewportBounds,
} from "@trazo/shared";

import type { Identity } from "@/lib/room/identity";
import { chunkElements, SceneTracker } from "@/lib/room/scene-tracker";
import { connectSocket, onServerMessage, type RealtimeSocket, SERVER_DISCONNECT, type SocketFactory } from "@/lib/room/socket";
import { TrailingThrottle } from "@/lib/room/throttle";

export type RoomPointer = RoomPointerMessage;
export type Snapshot = Extract<ServerMessage, { type: "snapshot" }>;
export type RoomEnd = RoomEndReason;

/** Lo que la sala supone de alguien que acaba de entrar. */
export const INITIAL_PRESENCE: Presence = { state: "active", selectedElementIds: [] };

const samePresence = (a: Presence, b: Presence) =>
  a.state === b.state &&
  a.selectedElementIds.length === b.selectedElementIds.length &&
  a.selectedElementIds.every((id, i) => id === b.selectedElementIds[i]);

const sameBounds = (a: ViewportBounds, b: ViewportBounds | null) => b !== null && a.every((value, i) => value === b[i]);

export interface RoomHandlers {
  onSnapshot: (snapshot: Snapshot) => void;
  onElements: (elements: SyncElement[]) => void;
  onPeers: (peers: Peer[]) => void;
  onPointer: (peerId: string, pointer: RoomPointer["pointer"], button: RoomPointer["button"]) => void;
  onPresence: (peerId: string, presence: Presence) => void;
  /** Lo que ve la persona a la que se sigue (solo llega mientras se la sigue). */
  onViewport: (bounds: ViewportBounds) => void;
  /** El dueño cambió los ajustes de la sala (también llegan en el snapshot). */
  onSettings: (settings: RoomSettings) => void;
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
  /** Presencia propia deseada y la que la sala tiene. */
  private presence = INITIAL_PRESENCE;
  private sentPresence = INITIAL_PRESENCE;
  private readonly presenceThrottle = new TrailingThrottle<Presence>(ROOM_PRESENCE_INTERVAL_MS, (presence) =>
    this.emitPresence(presence),
  );
  /** A quién se sigue (id de su conexión) y cuántos siguen esta vista. */
  private following: string | null = null;
  private followers = 0;
  private viewport: ViewportBounds | null = null;
  private sentViewport: ViewportBounds | null = null;
  private readonly viewportThrottle = new TrailingThrottle<ViewportBounds>(ROOM_VIEWPORT_INTERVAL_MS, (bounds) =>
    this.emitViewport(bounds),
  );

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

  /** Selección y actividad propias; sale solo si cambió, como mucho cada ROOM_PRESENCE_INTERVAL_MS. */
  sendPresence(presence: Presence): void {
    this.presence = presence;
    if (!this.ended) this.presenceThrottle.push(presence);
  }

  /** Lo que se ve ahora: solo sale si alguien sigue esta vista (y si cambió). */
  sendViewport(bounds: ViewportBounds): void {
    this.viewport = bounds;
    if (!this.ended && this.followers > 0) this.viewportThrottle.push(bounds);
  }

  follow(peerId: string | null): void {
    if (peerId === this.following) return;
    this.following = peerId;
    if (this.joined && this.socket.connected) this.socket.emit("follow", { peerId });
  }

  /** Excalidraw avisa un cambio de seguido en dos pasos: dejar de seguir solo a quien se sigue. */
  unfollow(peerId: string): void {
    if (this.following === peerId) this.follow(null);
  }

  stop(): void {
    this.ended = true;
    this.clearSceneTimer();
    this.presenceThrottle.cancel();
    this.viewportThrottle.cancel();
    this.socket.disconnect();
  }

  private emitPresence(presence: Presence): boolean {
    if (!this.joined || !this.socket.connected || samePresence(presence, this.sentPresence)) return false;
    this.socket.emit("presence", presence);
    this.sentPresence = presence;
    return true;
  }

  private emitViewport(bounds: ViewportBounds): boolean {
    if (!this.joined || !this.socket.connected || this.followers === 0 || sameBounds(bounds, this.sentViewport)) return false;
    this.socket.emit("viewport", { bounds });
    this.sentViewport = bounds;
    return true;
  }

  /** Conexión nueva: la sala no sabe nada de la presencia, de a quién se seguía ni de seguidores. */
  private resetPresence(): void {
    this.sentPresence = INITIAL_PRESENCE;
    this.following = null;
    this.followers = 0;
    this.sentViewport = null;
    this.presenceThrottle.push(this.presence);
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
        this.resetPresence();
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
      case "presence":
        handlers.onPresence(message.peerId, { state: message.state, selectedElementIds: message.selectedElementIds });
        return;
      case "followers":
        this.setFollowers(message.count);
        return;
      case "viewport":
        if (message.peerId === this.following) handlers.onViewport(message.bounds);
        return;
      case "settings":
        handlers.onSettings(message.settings);
        return;
      case "closed":
        this.end(message.reason);
        return;
      case "poke":
        return;
    }
  }

  /** Alguien empezó a seguir esta vista: recibe la actual sin esperar a que se mueva. */
  private setFollowers(count: number): void {
    const more = count > this.followers;
    this.followers = count;
    if (!more || !this.viewport) return;
    this.sentViewport = null;
    this.viewportThrottle.push(this.viewport);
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
