/**
 * Avisos entre pestañas sobre el sync. Un BroadcastChannel no recibe sus propios mensajes:
 * `publish` también los entrega en esta pestaña.
 */
export type SyncMessage =
  | { type: "scene-changed"; boardId: string }
  | { type: "library-changed" }
  | { type: "board-purged"; boardId: string }
  | { type: "status"; status: unknown }
  | { type: "sync-request" };

const CHANNEL_NAME = "trazo:sync";
type Listener = (message: SyncMessage) => void;

const listeners = new Set<Listener>();
let channel: BroadcastChannel | null = null;

function ensureChannel(): BroadcastChannel | null {
  if (channel || typeof BroadcastChannel === "undefined") return channel;
  channel = new BroadcastChannel(CHANNEL_NAME);
  channel.addEventListener("message", (event: MessageEvent<SyncMessage>) => deliver(event.data));
  return channel;
}

function deliver(message: SyncMessage) {
  for (const listener of listeners) listener(message);
}

export function publish(message: SyncMessage): void {
  ensureChannel()?.postMessage(message);
  deliver(message);
}

export function subscribe(listener: Listener): () => void {
  ensureChannel();
  listeners.add(listener);
  return () => listeners.delete(listener);
}
