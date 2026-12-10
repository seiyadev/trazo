import { describe, expect, it, vi } from "vitest";
import { acquireInstanceLock, AnotherInstanceError, waitForLock } from "../src/db/instance-lock.js";

/** Reloj falso: `sleep` avanza el tiempo en vez de esperar. */
function fakeClock() {
  let time = 0;
  return {
    now: () => time,
    sleep: vi.fn(async (ms: number) => {
      time += ms;
    }),
  };
}

describe("waitForLock", () => {
  it("returns at once when the lock is free", async () => {
    const clock = fakeClock();
    const onWaiting = vi.fn();
    await waitForLock({ tryLock: async () => true, waitMs: 5000, onWaiting, ...clock });
    expect(onWaiting).not.toHaveBeenCalled();
    expect(clock.sleep).not.toHaveBeenCalled();
  });

  it("waits while an overlapping restart still holds it", async () => {
    const clock = fakeClock();
    const onWaiting = vi.fn();
    const answers = [false, false, true];
    await waitForLock({ tryLock: async () => answers.shift()!, waitMs: 5000, retryMs: 1000, onWaiting, ...clock });
    expect(onWaiting).toHaveBeenCalledOnce();
    expect(clock.now()).toBe(2000);
  });

  it("gives up with a clear error once the wait is over", async () => {
    const clock = fakeClock();
    const tryLock = vi.fn(async () => false);
    const attempt = waitForLock({ tryLock, waitMs: 2500, retryMs: 1000, ...clock });
    await expect(attempt).rejects.toBeInstanceOf(AnotherInstanceError);
    await expect(attempt).rejects.toThrow(/una sola instancia/);
    // 0, 1000, 2000 y el último intento justo al vencer.
    expect(tryLock).toHaveBeenCalledTimes(4);
    expect(clock.now()).toBe(2500);
  });

  it("tries once and fails right away with no wait", async () => {
    const clock = fakeClock();
    const tryLock = vi.fn(async () => false);
    await expect(waitForLock({ tryLock, waitMs: 0, ...clock })).rejects.toBeInstanceOf(AnotherInstanceError);
    expect(tryLock).toHaveBeenCalledOnce();
  });
});

// Con Postgres real (p. ej. el del stack local): PG_TEST_URL=postgres://trazo:…@127.0.0.1:5433/trazo
const url = process.env.PG_TEST_URL;

describe.skipIf(!url)("acquireInstanceLock against a real Postgres", () => {
  it("lets one holder at a time and frees the lock on release", async () => {
    // Clave propia: una API de desarrollo puede tener la real tomada en la misma base.
    const key = BigInt(Date.now());
    const first = await acquireInstanceLock(url!, { key, waitMs: 0 });
    await expect(acquireInstanceLock(url!, { key, waitMs: 300, retryMs: 100 })).rejects.toBeInstanceOf(AnotherInstanceError);
    await first.release();
    const second = await acquireInstanceLock(url!, { key, waitMs: 0 });
    await second.release();
  });
});
