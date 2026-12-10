import { type BeforeApplicationShutdown, Inject, Logger } from "@nestjs/common";
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  type OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import { SkipThrottle } from "@nestjs/throttler";
import { type PeerIdentity, ROOM_NAMESPACE, roomAuthSchema, roomClientEvents, type ServerMessage, WS_PATH, WS_REJECT } from "@trazo/shared";
import type { Namespace, Socket } from "socket.io";
import type { Auth } from "../auth/auth.js";
import { AUTH } from "../config/tokens.js";
import type { RoomMember } from "./live-room.js";
import { RateLimiter } from "./rate-limiter.js";
import { RoomHub, type RoomRef } from "./room-hub.js";
import { RoomsService } from "./rooms.service.js";
import { emitMessage, sessionUserId } from "./socket-io.js";

/** Lo que el handshake deja en `socket.data` para la conexión. */
interface Handshake {
  room: RoomRef;
  peer: PeerIdentity;
}

/** Mensajes que solo valen al momento: se descartan si la red va atrasada. */
const VOLATILE_MESSAGES: ReadonlySet<ServerMessage["type"]> = new Set(["pointer", "viewport"]);

const REJECTIONS: ReadonlySet<string> = new Set(Object.values(WS_REJECT));

function isRejection(error: unknown): error is Error {
  return error instanceof Error && REJECTIONS.has(error.message);
}

interface Joined {
  roomId: string;
  member: RoomMember;
}

/**
 * Salas en vivo sobre socket.io: el invitado entra con el token en el `auth` del handshake, el
 * dueño además lleva su cookie. Valida cada evento, limita la frecuencia y deja el estado al hub.
 */
@SkipThrottle()
@WebSocketGateway({ path: WS_PATH, namespace: ROOM_NAMESPACE })
export class RoomsGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, BeforeApplicationShutdown {
  @WebSocketServer() private readonly namespace!: Namespace;
  private readonly logger = new Logger(RoomsGateway.name);
  private readonly joined = new WeakMap<Socket, Joined>();

  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    private readonly rooms: RoomsService,
    private readonly hub: RoomHub,
  ) {}

  afterInit(namespace: Namespace): void {
    namespace.use((socket, next) => {
      this.handshake(socket).then(
        (handshake) => {
          socket.data = handshake;
          next();
        },
        (error: unknown) => {
          if (isRejection(error)) return next(error);
          // Un fallo nuestro (p. ej. la base) no es culpa del cliente: corta sin rechazar y reintenta.
          this.logger.error({ err: error }, "room handshake failed");
          socket.conn.close();
        },
      );
    });
  }

  async handleConnection(socket: Socket): Promise<void> {
    const { room, peer } = socket.data as Handshake;
    const limiter = new RateLimiter();
    // Quien inunda pierde la conexión (no la sala): el cliente reconecta y el snapshot lo pone al día.
    socket.use((_packet, next) => (limiter.take() ? next() : socket.conn.close()));
    const member: RoomMember = {
      peer,
      // Un puntero o una vista viejos no sirven: si la red va atrasada se descartan.
      send: (message) => emitMessage(VOLATILE_MESSAGES.has(message.type) ? socket.volatile : socket, message),
      close: () => socket.disconnect(true),
    };
    // Nest no espera esta promesa: un fallo al cargar la sala (la base) no debe quedar sin atender.
    const result = await this.hub.join(room, member).catch((error: unknown) => {
      this.logger.error({ err: error, roomId: room.id }, "room join failed");
      return null;
    });
    if (!result) {
      socket.conn.close();
      return;
    }
    if (!result.joined) {
      emitMessage(socket, { type: "closed", reason: result.reason });
      socket.disconnect(true);
      return;
    }
    if (socket.disconnected) {
      await this.hub.leave(room.id, member);
      return;
    }
    this.joined.set(socket, { roomId: room.id, member });
  }

  handleDisconnect(socket: Socket): void {
    const joined = this.joined.get(socket);
    if (!joined) return;
    this.joined.delete(socket);
    void this.hub.leave(joined.roomId, joined.member);
  }

  @SubscribeMessage("elements")
  onElements(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): void {
    const parsed = roomClientEvents.elements.safeParse(body);
    if (!parsed.success) return this.reject(socket);
    const joined = this.joined.get(socket);
    if (joined) this.hub.receiveElements(joined.roomId, joined.member, parsed.data.elements);
  }

  @SubscribeMessage("pointer")
  onPointer(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): void {
    const parsed = roomClientEvents.pointer.safeParse(body);
    if (!parsed.success) return this.reject(socket);
    const joined = this.joined.get(socket);
    if (!joined) return;
    this.hub.relay(joined.roomId, joined.member, { type: "pointer", peerId: joined.member.peer.id, ...parsed.data });
  }

  @SubscribeMessage("presence")
  onPresence(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): void {
    const parsed = roomClientEvents.presence.safeParse(body);
    if (!parsed.success) return this.reject(socket);
    const joined = this.joined.get(socket);
    if (joined) this.hub.updatePresence(joined.roomId, joined.member, parsed.data);
  }

  @SubscribeMessage("follow")
  onFollow(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): void {
    const parsed = roomClientEvents.follow.safeParse(body);
    if (!parsed.success) return this.reject(socket);
    const joined = this.joined.get(socket);
    if (joined) this.hub.follow(joined.roomId, joined.member, parsed.data.peerId);
  }

  @SubscribeMessage("viewport")
  onViewport(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): void {
    const parsed = roomClientEvents.viewport.safeParse(body);
    if (!parsed.success) return this.reject(socket);
    const joined = this.joined.get(socket);
    if (joined) this.hub.relayViewport(joined.roomId, joined.member, parsed.data.bounds);
  }

  /**
   * Antes de que Nest cierre socket.io y la base: corta las conexiones (los clientes reconectan
   * solos a la API nueva) y guarda lo pendiente de cada sala.
   */
  async beforeApplicationShutdown(): Promise<void> {
    for (const socket of this.namespace.sockets.values()) socket.conn.close();
    await this.hub.flushAll();
  }

  /** La sala se resuelve una vez, en el handshake; el dueño se reconoce por la sesión. */
  private async handshake(socket: Socket): Promise<Handshake> {
    const auth = roomAuthSchema.safeParse(socket.handshake.auth);
    if (!auth.success) throw new Error(WS_REJECT.invalid);
    const [room, userId] = await Promise.all([this.rooms.resolve(auth.data.roomId, auth.data.token), sessionUserId(this.auth, socket)]);
    if (!room) throw new Error(WS_REJECT.notFound);
    return { room, peer: { id: socket.id, name: auth.data.name, color: auth.data.color, isOwner: userId === room.ownerId } };
  }

  /** Un evento que no cumple el protocolo es un cliente roto o malicioso: fuera, sin reintento. */
  private reject(socket: Socket): void {
    this.logger.warn({ socket: socket.id }, "invalid room event");
    socket.disconnect(true);
  }
}
