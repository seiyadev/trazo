import { liveQuery, type Subscription } from "dexie";

import { db } from "@/lib/db/schema";
import { isAppError } from "@/lib/errors";
import { publish, subscribe, type SyncMessage } from "@/lib/sync/channel";
import { runSync } from "@/lib/sync/engine";
import { openPokeChannel } from "@/lib/sync/poke";
import { setSyncStatus, type SyncStatus, useSyncStatus } from "@/lib/sync/sync-store";
import type { SyncTransport } from "@/lib/sync/transport";

const LEADER_LOCK = "trazo:sync-leader";
/** Espera tras el último cambio local antes de subir (agrupa ráfagas de guardados). */
export const PUSH_DELAY_MS = 2000;
/** Pull periódico mientras la pestaña está visible. */
export const PULL_INTERVAL_MS = 30_000;
const RETRY_BASE_MS = 5000;
const RETRY_MAX_MS = 60_000;

export interface RunnerHooks {
  /** La sesión venció: la cuenta se vuelve a consultar (y el sync se detiene si no hay sesión). */
  onUnauthorized?: () => void;
}

const supportsLocks = () => typeof navigator !== "undefined" && "locks" in navigator;

/**
 * Programa las pasadas de sync en la pestaña líder: una sola pestaña visible tiene el Web Lock
 * y hace toda la red; al ocultarse lo suelta para que otra visible tome el relevo.
 */
export class SyncRunner {
  private leading = false;
  private releaseLeader: (() => void) | null = null;
  private lockRequest: AbortController | null = null;
  private running = false;
  private again = false;
  private firstRun = true;
  private failures = 0;
  private pushTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private interval: ReturnType<typeof setInterval> | null = null;
  private outboxWatch: Subscription | null = null;
  private unsubscribe: (() => void) | null = null;
  private closePokes: (() => void) | null = null;
  private stopped = false;

  private readonly transport: SyncTransport;
  private readonly hooks: RunnerHooks;

  constructor(transport: SyncTransport, hooks: RunnerHooks = {}) {
    this.transport = transport;
    this.hooks = hooks;
  }

  start(): void {
    this.unsubscribe = subscribe(this.onMessage);
    document.addEventListener("visibilitychange", this.onVisibility);
    window.addEventListener("online", this.onOnline);
    if (document.visibilityState === "visible") this.requestLeadership();
  }

  stop(): void {
    this.stopped = true;
    this.unsubscribe?.();
    document.removeEventListener("visibilitychange", this.onVisibility);
    window.removeEventListener("online", this.onOnline);
    this.resign();
    setSyncStatus({ phase: "off", error: null });
  }

  /** "Sincronizar ahora" (o un aviso de otra pestaña): corre ya si esta pestaña es líder. */
  syncNow(): void {
    if (this.leading) void this.run();
    else publish({ type: "sync-request" });
  }

  private requestLeadership(): void {
    if (this.leading || this.lockRequest || this.stopped) return;
    if (!supportsLocks()) {
      this.becomeLeader();
      return;
    }
    const request = new AbortController();
    this.lockRequest = request;
    navigator.locks
      .request(LEADER_LOCK, { signal: request.signal }, () => {
        this.lockRequest = null;
        this.becomeLeader();
        return new Promise<void>((resolve) => {
          this.releaseLeader = resolve;
        });
      })
      .catch(() => {
        // AbortError: la pestaña se ocultó o se detuvo el sync antes de obtener el lock.
        if (this.lockRequest === request) this.lockRequest = null;
      });
  }

  private becomeLeader(): void {
    if (this.stopped) {
      this.releaseLeader?.();
      return;
    }
    this.leading = true;
    this.interval = setInterval(() => void this.run(), PULL_INTERVAL_MS);
    this.outboxWatch = liveQuery(() => db.outbox.count()).subscribe({
      next: (count) => {
        if (count > 0) this.schedulePush();
      },
      error: (error: unknown) => console.warn("[trazo] outbox watch failed", error),
    });
    this.closePokes = openPokeChannel(() => void this.run());
    void this.run();
  }

  private resign(): void {
    this.lockRequest?.abort();
    this.lockRequest = null;
    this.leading = false;
    this.outboxWatch?.unsubscribe();
    this.outboxWatch = null;
    this.closePokes?.();
    this.closePokes = null;
    for (const timer of [this.pushTimer, this.retryTimer]) if (timer) clearTimeout(timer);
    if (this.interval) clearInterval(this.interval);
    this.pushTimer = this.retryTimer = this.interval = null;
    this.releaseLeader?.();
    this.releaseLeader = null;
  }

  private schedulePush(): void {
    if (this.pushTimer || this.retryTimer) return;
    this.pushTimer = setTimeout(() => {
      this.pushTimer = null;
      void this.run();
    }, PUSH_DELAY_MS);
  }

  private async run(): Promise<void> {
    if (!this.leading) return;
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    try {
      do {
        this.again = false;
        this.setStatus({ phase: "syncing" });
        await runSync(this.transport, { scanAllFiles: this.firstRun });
        this.firstRun = false;
        this.failures = 0;
        this.setStatus({ phase: "idle", lastSyncedAt: Date.now(), error: null });
      } while (this.again && this.leading);
    } catch (error) {
      this.handleFailure(error);
    } finally {
      this.running = false;
    }
  }

  private handleFailure(error: unknown): void {
    const code = isAppError(error) ? error.code : "server/unavailable";
    if (!isAppError(error)) console.error("[trazo] sync failed", error);
    if (code === "auth/required") {
      this.setStatus({ phase: "error", error: code });
      this.hooks.onUnauthorized?.();
      return;
    }
    const offline = code === "network/offline" || code === "server/unavailable";
    this.setStatus({ phase: offline ? "offline" : "error", error: code });
    this.failures += 1;
    const delay = Math.min(RETRY_BASE_MS * 2 ** (this.failures - 1), RETRY_MAX_MS);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.run();
    }, delay);
  }

  private setStatus(patch: Partial<SyncStatus>): void {
    setSyncStatus(patch);
    publish({ type: "status", status: useSyncStatus.getState() });
  }

  private onMessage = (message: SyncMessage) => {
    if (message.type === "sync-request" && this.leading) void this.run();
    // Las pestañas que no son líderes muestran el estado de la líder.
    if (message.type === "status" && !this.leading) setSyncStatus(message.status as SyncStatus);
  };

  private onVisibility = () => {
    if (document.visibilityState === "visible") {
      this.requestLeadership();
      if (this.leading) void this.run();
      return;
    }
    if (!this.leading) {
      this.lockRequest?.abort();
      this.lockRequest = null;
      return;
    }
    // Último push antes de soltar el lock: en iPadOS una pestaña oculta congela sus timers.
    void this.run().finally(() => {
      if (document.visibilityState === "hidden") this.resign();
    });
  };

  private onOnline = () => {
    if (this.leading) void this.run();
  };
}
