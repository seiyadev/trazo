/**
 * Manda el valor más reciente como mucho cada `intervalMs`: el primero sale al momento y el
 * último nunca se pierde. `send` devuelve si de verdad mandó algo (si no, no hay espera).
 */
export class TrailingThrottle<T> {
  private queued: { value: T } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly intervalMs: number;
  private readonly send: (value: T) => boolean;

  constructor(intervalMs: number, send: (value: T) => boolean) {
    this.intervalMs = intervalMs;
    this.send = send;
  }

  push(value: T): void {
    this.queued = { value };
    if (!this.timer) this.flush();
  }

  cancel(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.queued = null;
  }

  private flush(): void {
    const queued = this.queued;
    this.queued = null;
    this.timer = null;
    if (!queued || !this.send(queued.value)) return;
    this.timer = setTimeout(() => this.flush(), this.intervalMs);
  }
}
