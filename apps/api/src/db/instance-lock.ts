import postgres from "postgres";

/** Clave fija del candado de instancia (distinta de la de migraciones; solo debe ser estable). */
export const INSTANCE_LOCK_KEY = 7_406_131_020_241_210n;
const DEFAULT_RETRY_MS = 1000;
const MS_PER_SECOND = 1000;

export class AnotherInstanceError extends Error {
  constructor(waitedMs: number) {
    super(
      `Otra instancia de la API ya usa esta base de datos (esperé ${Math.round(waitedMs / MS_PER_SECOND)} s). ` +
        "trazo corre una sola instancia: las salas en vivo viven en memoria y se partirían entre dos.",
    );
    this.name = "AnotherInstanceError";
  }
}

export interface WaitForLockOptions {
  tryLock: () => Promise<boolean>;
  waitMs: number;
  retryMs?: number;
  /** Avisa una vez, al primer intento fallido (un reinicio solapado tarda unos segundos en soltarlo). */
  onWaiting?: () => void;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Reintenta hasta tomar el candado; pasado `waitMs`, otra instancia lo tiene de verdad. */
export async function waitForLock({
  tryLock,
  waitMs,
  retryMs = DEFAULT_RETRY_MS,
  onWaiting,
  now = Date.now,
  sleep = defaultSleep,
}: WaitForLockOptions): Promise<void> {
  const deadline = now() + waitMs;
  for (let attempt = 0; ; attempt += 1) {
    if (await tryLock()) return;
    if (attempt === 0) onWaiting?.();
    const left = deadline - now();
    if (left <= 0) throw new AnotherInstanceError(waitMs);
    await sleep(Math.min(retryMs, left));
  }
}

export interface InstanceLock {
  release(): Promise<void>;
}

/**
 * Toma el candado consultivo de instancia en una conexión propia que vive lo que vive el proceso:
 * Postgres lo suelta solo si el proceso muere. Sin vencimiento ni reciclaje de la conexión, o el
 * candado se soltaría en silencio.
 */
export async function acquireInstanceLock(
  url: string,
  { key = INSTANCE_LOCK_KEY, ...options }: Omit<WaitForLockOptions, "tryLock"> & { key?: bigint },
): Promise<InstanceLock> {
  const client = postgres(url, { max: 1, idle_timeout: null, max_lifetime: null, onnotice: () => {} });
  try {
    await waitForLock({
      ...options,
      tryLock: async () => {
        const [row] = await client<{ locked: boolean }[]>`
          select pg_try_advisory_lock(${key.toString()}::bigint) as locked`;
        return row?.locked === true;
      },
    });
  } catch (error) {
    await client.end();
    throw error;
  }
  return { release: () => client.end() };
}
