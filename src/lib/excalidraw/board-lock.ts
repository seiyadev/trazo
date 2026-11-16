/**
 * One editing tab per board. A Web Lock (`trazo:board:<id>`) marks the owner;
 * other tabs open the board read-only. "Editar aquí" asks the owner over a
 * BroadcastChannel to save and release, then waits for the lock.
 * Locks are released automatically when a tab closes or crashes.
 */

const CHANNEL_NAME = "trazo:boards";

type LockMessage = { type: "release-request"; boardId: string; from: string };

export interface BoardLockHandlers {
  /** Flush pending saves before handing the board to another tab. */
  beforeRelease: () => Promise<void>;
  /** Another tab took over: switch to read-only. */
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
   * Tries to become the owner without waiting. Retries briefly: a lock released
   * by a previous mount (route change, React StrictMode) frees asynchronously.
   */
  async tryAcquire(attempts = 4, delayMs = 120): Promise<boolean> {
    if (!supportsLocks()) return true; // No Web Locks: no protection, still editable.
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      if (this.disposed) return false;
      if (await this.request(true)) return true;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    return false;
  }

  /** Ask the current owner to save and release, then wait for the lock. */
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
          // Hold the lock until release() resolves this promise.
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
