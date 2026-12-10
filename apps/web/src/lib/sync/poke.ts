import { SYNC_NAMESPACE } from "@trazo/shared";

import { connectSocket, onServerMessage, type SocketFactory } from "@/lib/room/socket";

/** Agrupa avisos seguidos (cada push propio también avisa) en una sola pasada. */
const POKE_DEBOUNCE_MS = 300;

/**
 * Aviso del servidor cuando la cuenta tiene cambios: el líder hace pull al momento en vez de
 * esperar al siguiente ciclo de 30 s. Sin sesión el servidor rechaza la conexión y socket.io deja
 * de intentarlo. Fuera del navegador (pruebas en Node) no hace nada.
 */
export function openPokeChannel(onPoke: () => void, createSocket?: SocketFactory): () => void {
  if (!createSocket && typeof window === "undefined") return () => {};
  let timer: ReturnType<typeof setTimeout> | null = null;
  const socket = (createSocket ?? connectSocket)(SYNC_NAMESPACE);
  onServerMessage(socket, (message) => {
    if (message.type !== "poke" || timer) return;
    timer = setTimeout(() => {
      timer = null;
      onPoke();
    }, POKE_DEBOUNCE_MS);
  });
  return () => {
    if (timer) clearTimeout(timer);
    socket.disconnect();
  };
}
