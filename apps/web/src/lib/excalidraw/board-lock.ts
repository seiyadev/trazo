/**
 * Una pestaña de edición por tablero. Un Web Lock (`trazo:board:<id>`) marca al propietario;
 * las demás pestañas abren el tablero en solo lectura. "Editar aquí" le pide al propietario,
 * por un BroadcastChannel, que guarde y libere, y luego espera el lock.
 * Los locks se liberan automáticamente cuando una pestaña se cierra o falla.
 */

const CHANNEL_NAME = "trazo:boards";

type LockMessage = { type: "release-request"; boardId: string; from: string };

export interface BoardLockHandlers {
  /** Hacer flush de los guardados pendientes antes de ceder el tablero a otra pestaña. */
  beforeRelease: () => Promise<void>;
  /** Otra pestaña tomó el control: pasar a solo lectura. */
  onLost: () => void;
}

const supportsLocks = () => typeof navigator !== "undefined" && "locks" in navigator;

export class BoardLock {
  private readonly boardId: string;
  private readonly handlers: BoardLockHandlers;
  private readonly tabId = crypto.randomUUID();
  private readonly channel: BroadcastChannel | null;
  private releaseHeld: (() => void) | null = null;
  private disposed = false;

  constructor(boardId: string, handlers: BoardLockHandlers) {
    this.boardId = boardId;
    this.handlers = handlers;
    this.channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL_NAME);
    this.channel?.addEventListener("message", this.onMessage);
  }

  private get name() {
    return `trazo:board:${this.boardId}`;
  }

  /**
   * Intenta convertirse en propietario sin esperar. Reintenta brevemente: un lock liberado
   * por un montaje previo (cambio de ruta, React StrictMode) se libera de forma asíncrona.
   */
  async tryAcquire(attempts = 4, delayMs = 120): Promise<boolean> {
    if (!supportsLocks()) return true; // Sin Web Locks: sin protección, pero sigue siendo editable.
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      if (this.disposed) return false;
      if (await this.request(true)) return true;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    return false;
  }

  /** Pedir al propietario actual que guarde y libere, y luego esperar el lock. */
  async takeOver(): Promise<void> {
    if (!supportsLocks()) return;
    const message: LockMessage = { type: "release-request", boardId: this.boardId, from: this.tabId };
    this.channel?.postMessage(message);
    await this.request(false);
  }

  release() {
    this.releaseHeld?.();
    this.releaseHeld = null;
  }

  dispose() {
    this.disposed = true;
    this.release();
    this.channel?.removeEventListener("message", this.onMessage);
    this.channel?.close();
  }

  private request(ifAvailable: boolean): Promise<boolean> {
    return new Promise((resolve) => {
      navigator.locks
        .request(this.name, { ifAvailable }, (lock) => {
          if (!lock || this.disposed) {
            resolve(false);
            return;
          }
          resolve(true);
          // Mantener el lock hasta que release() resuelva esta promesa.
          return new Promise<void>((done) => {
            this.releaseHeld = done;
          });
        })
        .catch(() => resolve(false));
    });
  }

  private onMessage = (event: MessageEvent<LockMessage>) => {
    const message = event.data;
    if (
      message?.type !== "release-request" ||
      message.boardId !== this.boardId ||
      message.from === this.tabId ||
      !this.releaseHeld
    ) {
      return;
    }
    void this.handlers
      .beforeRelease()
      .catch((error) => console.error("[trazo] flush before handoff failed", error))
      .finally(() => {
        this.release();
        this.handlers.onLost();
      });
  };
}
