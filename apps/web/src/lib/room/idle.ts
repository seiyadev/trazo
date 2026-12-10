import type { PeerState } from "@trazo/shared";

/** Sin tocar nada este tiempo, los demás ven el cursor atenuado. */
export const IDLE_AFTER_MS = 60_000;

/**
 * Estado de presencia propio, sin DOM: `active` con cualquier actividad, `idle` tras
 * IDLE_AFTER_MS sin ella y `away` mientras la pestaña está oculta. Solo avisa los cambios.
 */
export class IdleTracker {
  private state: PeerState = "active";
  private hidden = false;
  private lastActivity: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly onChange: (state: PeerState) => void;
  private readonly now: () => number;

  constructor(onChange: (state: PeerState) => void, now: () => number = Date.now) {
    this.onChange = onChange;
    this.now = now;
    this.lastActivity = now();
    this.arm(IDLE_AFTER_MS);
  }

  current(): PeerState {
    return this.state;
  }

  /** Puntero, teclado o rueda. Barato: el temporizador no se rearma en cada movimiento. */
  activity(): void {
    this.lastActivity = this.now();
    if (this.hidden) return;
    this.set("active");
    if (!this.timer) this.arm(IDLE_AFTER_MS);
  }

  visibility(hidden: boolean): void {
    this.hidden = hidden;
    if (hidden) {
      this.clear();
      this.set("away");
      return;
    }
    this.activity();
  }

  stop(): void {
    this.clear();
  }

  private check(): void {
    this.timer = null;
    const quietFor = this.now() - this.lastActivity;
    if (quietFor >= IDLE_AFTER_MS) this.set("idle");
    else this.arm(IDLE_AFTER_MS - quietFor);
  }

  private arm(ms: number): void {
    this.timer = setTimeout(() => this.check(), ms);
  }

  private clear(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private set(state: PeerState): void {
    if (state === this.state) return;
    this.state = state;
    this.onChange(state);
  }
}
