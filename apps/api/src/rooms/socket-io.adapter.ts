import type { INestApplication } from "@nestjs/common";
import { IoAdapter } from "@nestjs/platform-socket.io";
import { WS_MAX_MESSAGE_BYTES, WS_PATH, WS_REJECT } from "@trazo/shared";
import type { IncomingMessage } from "node:http";
import type { Server, ServerOptions } from "socket.io";

/**
 * socket.io en `/ws`, sobre el mismo servidor HTTP que la API (Caddy y Vite lo reenvían). Las
 * opciones dependen del entorno (el origen), por eso viven aquí y no en los decoradores.
 */
export class SocketIoAdapter extends IoAdapter {
  constructor(
    app: INestApplication,
    private readonly appOrigin: string,
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: Partial<ServerOptions>): Server {
    const serverOptions: Partial<ServerOptions> = {
      ...options,
      path: WS_PATH,
      // Solo websocket: el handshake siempre trae Origin (un GET de long-polling del mismo origen
      // no lo manda) y no hay sesiones de polling que guardar.
      transports: ["websocket"],
      serveClient: false,
      maxHttpBufferSize: WS_MAX_MESSAGE_BYTES,
      // Un websocket abierto desde otra página llevaría la cookie: solo se acepta el origen de la app.
      allowRequest: (request: IncomingMessage, callback: (error: string | null | undefined, success: boolean) => void) =>
        callback(null, request.headers.origin === this.appOrigin),
    };
    const server = super.createIOServer(port, serverOptions as ServerOptions) as Server;
    // Solo existen los espacios de las salas y del sync.
    server.of("/").use((_socket, next) => next(new Error(WS_REJECT.invalid)));
    return server;
  }
}
