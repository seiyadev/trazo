import { Inject, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { type OnGatewayConnection, type OnGatewayInit, WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
import { SkipThrottle } from "@nestjs/throttler";
import { SYNC_NAMESPACE, WS_PATH, WS_REJECT } from "@trazo/shared";
import type { Namespace, Socket } from "socket.io";
import type { Auth } from "../auth/auth.js";
import { AUTH } from "../config/tokens.js";
import { SyncEvents } from "../sync/sync-events.js";
import { emitMessage, sessionUserId } from "./socket-io.js";

/** Una sala de socket.io por cuenta: todos sus dispositivos conectados. */
const accountRoom = (userId: string) => `user:${userId}`;

/**
 * Aviso del sync: cada `rev` nuevo de una cuenta manda `poke` a sus conexiones y el líder de
 * cada dispositivo hace pull al momento. Solo con sesión (cookie).
 */
@SkipThrottle()
@WebSocketGateway({ path: WS_PATH, namespace: SYNC_NAMESPACE })
export class SyncGateway implements OnGatewayInit, OnGatewayConnection, OnModuleInit, OnModuleDestroy {
  @WebSocketServer() private readonly namespace!: Namespace;
  private stopListening: (() => void) | null = null;

  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    private readonly events: SyncEvents,
  ) {}

  afterInit(namespace: Namespace): void {
    namespace.use((socket, next) => {
      void sessionUserId(this.auth, socket).then((userId) => {
        if (!userId) return next(new Error(WS_REJECT.unauthorized));
        socket.data.userId = userId;
        next();
      });
    });
  }

  onModuleInit(): void {
    this.stopListening = this.events.on(({ ownerId, rev }) => emitMessage(this.namespace.to(accountRoom(ownerId)), { type: "poke", rev }));
  }

  onModuleDestroy(): void {
    this.stopListening?.();
  }

  handleConnection(socket: Socket): void {
    void socket.join(accountRoom(socket.data.userId as string));
  }
}
