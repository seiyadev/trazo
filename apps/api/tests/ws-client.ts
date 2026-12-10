import { fromSocketEvent, type ServerMessage, WS_PATH } from "@trazo/shared";
import { io, type Socket } from "socket.io-client";

export interface TestSocketOptions {
  namespace: string;
  headers?: Record<string, string>;
  auth?: Record<string, unknown>;
}

/** Cliente de prueba (socket.io sin reconexión): junta los mensajes y deja esperar por tipo. */
export class TestSocket {
  readonly messages: ServerMessage[] = [];
  /** Motivo de la desconexión ("io server disconnect" si el servidor la cerró). */
  readonly disconnected: Promise<string>;
  private waiters: (() => void)[] = [];

  private constructor(private readonly socket: Socket) {
    socket.onAny((event: string, payload: unknown) => {
      const message = fromSocketEvent(event, payload);
      if (message) this.messages.push(message);
      for (const wake of this.waiters.splice(0)) wake();
    });
    this.disconnected = new Promise((resolve) => socket.on("disconnect", (reason) => resolve(reason)));
  }

  /** Conecta o rechaza con el motivo del servidor (`connect_error`). */
  static connect(url: string, { namespace, headers = {}, auth }: TestSocketOptions): Promise<TestSocket> {
    const socket = io(`${url}${namespace}`, {
      path: WS_PATH,
      transports: ["websocket"],
      extraHeaders: headers,
      auth,
      reconnection: false,
      forceNew: true,
    });
    return new Promise((resolve, reject) => {
      const client = new TestSocket(socket);
      socket.once("connect", () => resolve(client));
      socket.once("connect_error", (error) => {
        socket.close();
        reject(error);
      });
    });
  }

  emit(event: string, payload: unknown): void {
    this.socket.emit(event, payload);
  }

  /** Siguiente mensaje de ese tipo (consume los anteriores de ese tipo). */
  async next<T extends ServerMessage["type"]>(type: T, timeoutMs = 3000): Promise<Extract<ServerMessage, { type: T }>> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const index = this.messages.findIndex((message) => message.type === type);
      if (index >= 0) return this.messages.splice(index, 1)[0] as Extract<ServerMessage, { type: T }>;
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error(`no "${type}" message`);
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, remaining);
        this.waiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }

  close(): void {
    this.socket.close();
  }
}
