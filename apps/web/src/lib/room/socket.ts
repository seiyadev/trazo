import { type ClientMessage, type ServerMessage, serverMessageSchema, WS_CLOSE, WS_PATH } from "@trazo/shared";

/** Lo que se usa de un WebSocket (en pruebas se inyecta uno falso). */
export interface SocketLike {
  readyState: number;
  send(data: string): void;
  close(code?: number): void;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
}

export type SocketFactory = (url: string) => SocketLike;

const OPEN = 1;
const RETRY_BASE_MS = 1000;
const RETRY_MAX_MS = 30_000;
/** Cierres definitivos: reintentar no cambiaría la respuesta. */
const FINAL_CODES: ReadonlySet<number> = new Set([
  WS_CLOSE.invalid,
  WS_CLOSE.unauthorized,
  WS_CLOSE.notFound,
  WS_CLOSE.full,
  WS_CLOSE.closed,
]);

export const defaultSocketFactory: SocketFactory = (url) => new WebSocket(url) as unknown as SocketLike;

/** `ws(s)://<host>/ws` del origen actual (Caddy o el proxy de Vite lo pasan a la API). */
export function socketUrl(location: { protocol: string; host: string }): string {
  return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${WS_PATH}`;
}

export interface ReconnectingSocketOptions {
  url: string;
  /** Primer mensaje en cada conexión (`join` o `sync`). */
  hello: () => ClientMessage;
  onMessage: (message: ServerMessage) => void;
  /** Conectado (`true`) o reconectando (`false`). */
  onConnection?: (connected: boolean) => void;
  /** Cierre definitivo, con su código. */
  onFinalClose?: (code: number) => void;
  createSocket?: SocketFactory;
}

/** Websocket que se reconecta con espera creciente hasta un cierre definitivo o `stop()`. */
export class ReconnectingSocket {
  private socket: SocketLike | null = null;
  private retries = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private readonly options: ReconnectingSocketOptions;

  constructor(options: ReconnectingSocketOptions) {
    this.options = options;
    this.connect();
  }

  get connected(): boolean {
    return this.socket?.readyState === OPEN;
  }

  send(message: ClientMessage): boolean {
    if (!this.socket || this.socket.readyState !== OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  stop(): void {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.socket?.close();
    this.socket = null;
  }

  private connect(): void {
    const socket = (this.options.createSocket ?? defaultSocketFactory)(this.options.url);
    this.socket = socket;
    socket.onopen = () => {
      this.retries = 0;
      socket.send(JSON.stringify(this.options.hello()));
      this.options.onConnection?.(true);
    };
    socket.onmessage = (event) => {
      const parsed = serverMessageSchema.safeParse(parseJson(event.data));
      if (parsed.success) this.options.onMessage(parsed.data);
    };
    socket.onclose = (event) => {
      if (this.socket !== socket || this.stopped) return;
      this.socket = null;
      if (FINAL_CODES.has(event.code)) {
        this.stopped = true;
        this.options.onFinalClose?.(event.code);
        return;
      }
      this.options.onConnection?.(false);
      const delay = Math.min(RETRY_BASE_MS * 2 ** this.retries, RETRY_MAX_MS);
      this.retries += 1;
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        if (!this.stopped) this.connect();
      }, delay);
    };
  }
}

function parseJson(data: unknown): unknown {
  if (typeof data !== "string") return undefined;
  try {
    return JSON.parse(data);
  } catch {
    return undefined;
  }
}
