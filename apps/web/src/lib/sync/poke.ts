import { ReconnectingSocket, type SocketFactory, socketUrl } from "@/lib/room/socket";

/** Agrupa avisos seguidos (cada push propio también avisa) en una sola pasada. */
const POKE_DEBOUNCE_MS = 300;

/**
 * Aviso del servidor cuando la cuenta tiene cambios: el líder hace pull al momento en vez de
 * esperar al siguiente ciclo de 30 s. Sin WebSocket (pruebas en Node) no hace nada.
 */
export function openPokeChannel(onPoke: () => void, createSocket?: SocketFactory): () => void {
  if (!createSocket && typeof WebSocket === "undefined") return () => {};
  let timer: ReturnType<typeof setTimeout> | null = null;
  const socket = new ReconnectingSocket({
    url: socketUrl(window.location),
    hello: () => ({ type: "sync" }),
    onMessage: (message) => {
      if (message.type !== "poke" || timer) return;
      timer = setTimeout(() => {
        timer = null;
        onPoke();
      }, POKE_DEBOUNCE_MS);
    },
    createSocket,
  });
  return () => {
    if (timer) clearTimeout(timer);
    socket.stop();
  };
}
