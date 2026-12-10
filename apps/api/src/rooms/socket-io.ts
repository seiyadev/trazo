import { type ServerMessage, toSocketEvent } from "@trazo/shared";
import { fromNodeHeaders } from "better-auth/node";
import type { Socket } from "socket.io";
import type { Auth } from "../auth/auth.js";

interface Emitter {
  emit(event: string, ...args: unknown[]): unknown;
}

/** Manda un mensaje como evento de socket.io (`type` es el nombre del evento). */
export function emitMessage(target: Emitter, message: ServerMessage): void {
  const [event, payload] = toSocketEvent(message);
  target.emit(event, payload);
}

/** Usuario de la sesión, con la cookie del handshake; null sin sesión. */
export async function sessionUserId(auth: Auth, socket: Socket): Promise<string | null> {
  try {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(socket.request.headers) });
    return session?.user.id ?? null;
  } catch {
    return null;
  }
}
