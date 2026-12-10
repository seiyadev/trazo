import type { IncomingMessage } from "node:http";
import { randomBytes } from "node:crypto";
import type { Duplex } from "node:stream";
import { type BeforeApplicationShutdown, Inject, Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import {
  type ClientMessage,
  clientMessageSchema,
  type Peer,
  type ServerMessage,
  WS_CLOSE,
  WS_MAX_MESSAGE_BYTES,
  WS_PATH,
} from "@trazo/shared";
import { fromNodeHeaders } from "better-auth/node";
import { type RawData, WebSocket, WebSocketServer } from "ws";
import type { Auth } from "../auth/auth.js";
import type { Env } from "../config/env.js";
import { AUTH, ENV } from "../config/tokens.js";
import type { RoomMember } from "./live-room.js";
import { RoomHub } from "./room-hub.js";
import { RoomsService } from "./rooms.service.js";
import { SyncPokes } from "./sync-pokes.js";

/** Primer mensaje (`join` o `sync`) en este plazo, o se cierra. */
const HELLO_TIMEOUT_MS = 10_000;
/** Latido: una conexión que no responde un ping en este tiempo se corta (redes móviles). */
const HEARTBEAT_MS = 30_000;
/** Mensajes por segundo sostenidos y ráfaga permitida por conexión. */
const RATE_PER_SECOND = 60;
const RATE_BURST = 120;
const PEER_ID_BYTES = 6;

type ConnectionState =
  | { kind: "new" }
  | { kind: "room"; roomId: string; member: RoomMember }
  | { kind: "sync"; userId: string }
  | { kind: "closed" };

/** Cubeta de fichas: aguanta ráfagas de trazos pero corta a quien inunda. */
class RateLimiter {
  private tokens = RATE_BURST;
  private last = Date.now();

  take(): boolean {
    const now = Date.now();
    this.tokens = Math.min(RATE_BURST, this.tokens + ((now - this.last) / 1000) * RATE_PER_SECOND);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

/**
 * Websocket en `/ws` sobre el mismo servidor HTTP (Caddy y Vite lo reenvían). Sirve las salas en
 * vivo (dueño por cookie, invitados por token) y el aviso de cambios del sync (`poke`).
 */
@Injectable()
export class WsGateway implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(WsGateway.name);
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: WS_MAX_MESSAGE_BYTES });
  private readonly alive = new WeakMap<WebSocket, boolean>();
  private heartbeat: NodeJS.Timeout | null = null;

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    @Inject(ENV) private readonly env: Env,
    @Inject(AUTH) private readonly auth: Auth,
    private readonly rooms: RoomsService,
    private readonly hub: RoomHub,
    private readonly pokes: SyncPokes,
  ) {}

  onApplicationBootstrap(): void {
    const server = this.adapterHost.httpAdapter.getHttpServer() as import("node:http").Server;
    server.on("upgrade", (request: IncomingMessage, socket: Duplex, head: Buffer) => this.onUpgrade(request, socket, head));
    this.heartbeat = setInterval(() => this.beat(), HEARTBEAT_MS);
    this.heartbeat.unref();
  }

  /** Antes de cerrar el servidor HTTP: los websockets abiertos lo dejarían esperando. */
  async beforeApplicationShutdown(): Promise<void> {
    if (this.heartbeat) clearInterval(this.heartbeat);
    for (const client of this.wss.clients) client.terminate();
    await new Promise<void>((resolve) => this.wss.close(() => resolve()));
  }

  private onUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    const path = (request.url ?? "").split("?")[0];
    if (path !== WS_PATH) return refuse(socket, "404 Not Found");
    // Un websocket abierto desde otra página llevaría la cookie: solo se acepta el origen de la app.
    if (request.headers.origin !== this.env.APP_ORIGIN) return refuse(socket, "403 Forbidden");
    this.wss.handleUpgrade(request, socket, head, (ws) => this.onConnection(ws, request));
  }

  private onConnection(ws: WebSocket, request: IncomingMessage): void {
    let state: ConnectionState = { kind: "new" };
    const limiter = new RateLimiter();
    this.alive.set(ws, true);
    ws.on("pong", () => this.alive.set(ws, true));
    // La sesión se valida una vez, con la cookie del handshake.
    const session = this.auth.api.getSession({ headers: fromNodeHeaders(request.headers) }).catch(() => null);
    const hello = setTimeout(() => close(WS_CLOSE.invalid), HELLO_TIMEOUT_MS);
    hello.unref();

    const send = (message: ServerMessage) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
    };
    const close = (code: number) => {
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close(code);
    };
    const pokeTarget = { send };

    const onMessage = async (message: ClientMessage) => {
      if (message.type === "join" && state.kind === "new") {
        clearTimeout(hello);
        state = { kind: "closed" };
        const room = await this.rooms.resolve(message.roomId, message.token);
        if (!room) return close(WS_CLOSE.notFound);
        const userId = (await session)?.user.id ?? null;
        const peer: Peer = {
          id: randomBytes(PEER_ID_BYTES).toString("base64url"),
          name: message.name,
          color: message.color,
          isOwner: userId === room.ownerId,
        };
        const member: RoomMember = { peer, send, close };
        if (ws.readyState !== WebSocket.OPEN) return;
        const result = await this.hub.join(room, member);
        if (!result.joined) return close(result.reason === "full" ? WS_CLOSE.full : WS_CLOSE.notFound);
        state = { kind: "room", roomId: room.id, member };
        if (ws.readyState !== WebSocket.OPEN) void this.hub.leave(room.id, member);
        return;
      }
      if (message.type === "sync" && state.kind === "new") {
        clearTimeout(hello);
        const userId = (await session)?.user.id;
        if (!userId) return close(WS_CLOSE.unauthorized);
        state = { kind: "sync", userId };
        this.pokes.add(userId, pokeTarget);
        return;
      }
      if (state.kind !== "room") return;
      if (message.type === "elements") {
        this.hub.receiveElements(state.roomId, state.member, message.elements);
      } else if (message.type === "pointer") {
        this.hub.relay(state.roomId, state.member, {
          type: "pointer",
          peerId: state.member.peer.id,
          pointer: message.pointer,
          button: message.button,
        });
      }
    };

    ws.on("message", (data: RawData, isBinary: boolean) => {
      if (isBinary || !limiter.take()) return close(isBinary ? WS_CLOSE.invalid : WS_CLOSE.rateLimited);
      const parsed = clientMessageSchema.safeParse(parseJson(data.toString()));
      if (!parsed.success) return close(WS_CLOSE.invalid);
      onMessage(parsed.data).catch((error: unknown) => {
        this.logger.error({ err: error }, "ws message failed");
        close(WS_CLOSE.invalid);
      });
    });

    ws.on("close", () => {
      clearTimeout(hello);
      const current = state;
      state = { kind: "closed" };
      if (current.kind === "room") void this.hub.leave(current.roomId, current.member);
      if (current.kind === "sync") this.pokes.remove(current.userId, pokeTarget);
    });
    ws.on("error", () => ws.terminate());
  }

  private beat(): void {
    for (const client of this.wss.clients) {
      if (!this.alive.get(client)) {
        client.terminate();
        continue;
      }
      this.alive.set(client, false);
      client.ping();
    }
  }
}

function refuse(socket: Duplex, status: string): void {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
