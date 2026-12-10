/** Mensajes por segundo sostenidos y ráfaga permitida por conexión. */
const RATE_PER_SECOND = 60;
const RATE_BURST = 120;

/** Cubeta de fichas: aguanta ráfagas de trazos pero corta a quien inunda. */
export class RateLimiter {
  private tokens = RATE_BURST;
  private last: number;

  constructor(private readonly now: () => number = Date.now) {
    this.last = now();
  }

  take(): boolean {
    const now = this.now();
    this.tokens = Math.min(RATE_BURST, this.tokens + ((now - this.last) / 1000) * RATE_PER_SECOND);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}
