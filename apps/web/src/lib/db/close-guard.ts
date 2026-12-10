/** Algo que debe escribirse antes de soltar la base (p. ej. el autoguardado pendiente). */
type Flusher = () => Promise<void>;

/** Tope de espera: la pestaña que actualiza el esquema no debe quedar bloqueada para siempre. */
export const FLUSH_BEFORE_CLOSE_TIMEOUT_MS = 3000;

const flushers = new Set<Flusher>();

/** Registra un flush que corre antes de cerrar la base por un cambio de versión. */
export function registerFlushBeforeClose(flush: Flusher): () => void {
  flushers.add(flush);
  return () => {
    flushers.delete(flush);
  };
}

/** Corre todos los flush registrados (los fallos no detienen a los demás) con un tope de tiempo. */
export async function flushBeforeClose(timeoutMs = FLUSH_BEFORE_CLOSE_TIMEOUT_MS): Promise<void> {
  const pending = Promise.allSettled([...flushers].map((flush) => flush()));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, timeoutMs);
  });
  await Promise.race([pending, timeout]);
  clearTimeout(timer);
}
