import { fromSocketEvent, type ServerMessage, WS_PATH } from "@trazo/shared";
import { io } from "socket.io-client";

/** Lo que se usa de un socket de socket.io (en pruebas se inyecta uno falso). */
export interface RealtimeSocket {
  readonly connected: boolean;
  /** `false` tras un rechazo del servidor o `disconnect()`: socket.io ya no reintenta. */
  readonly active: boolean;
  readonly volatile: { emit(event: string, payload: unknown): unknown };
  on(event: "connect", listener: () => void): unknown;
  on(event: "disconnect", listener: (reason: string) => void): unknown;
  on(event: "connect_error", listener: (error: Error) => void): unknown;
  onAny(listener: (event: string, payload: unknown) => void): unknown;
  emit(event: string, payload: unknown): unknown;
  disconnect(): unknown;
}

export type SocketFactory = (namespace: string, auth?: Record<string, unknown>) => RealtimeSocket;

const RETRY_BASE_MS = 1000;
const RETRY_MAX_MS = 30_000;

/** El servidor cortó a propósito (sala cerrada, evento inválido): socket.io no reintenta. */
export const SERVER_DISCONNECT = "io server disconnect";

/**
 * Socket.io en el mismo origen de la página (Caddy o el proxy de Vite pasan `/ws` a la API).
 * Se reconecta solo con espera creciente. Una conexión propia por socket: si compartieran, un
 * espacio reusaría el `auth` de una sala anterior.
 */
export const connectSocket: SocketFactory = (namespace, auth) =>
  io(namespace, {
    path: WS_PATH,
    transports: ["websocket"],
    auth,
    forceNew: true,
    reconnectionDelay: RETRY_BASE_MS,
    reconnectionDelayMax: RETRY_MAX_MS,
  }) as unknown as RealtimeSocket;

/** Mensajes del servidor, ya validados; lo desconocido se ignora. */
export function onServerMessage(socket: RealtimeSocket, listener: (message: ServerMessage) => void): void {
  socket.onAny((event, payload) => {
    const message = fromSocketEvent(event, payload);
    if (message) listener(message);
  });
}
