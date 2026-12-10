/**
 * Reloj lógico híbrido (HLC). Cada escritura de metadatos lleva un sello comparable como
 * texto: `<ms>:<contador>:<dispositivo>`, con ceros a la izquierda para que el orden
 * lexicográfico sea el orden temporal. Recibir un sello adelanta el reloj local, así un
 * dispositivo con la hora adelantada no gana para siempre.
 */
export interface ClockState {
  ms: number;
  counter: number;
}

export type Stamp = string;

const MS_WIDTH = 15;
const COUNTER_WIDTH = 6;
const MAX_COUNTER = 10 ** COUNTER_WIDTH - 1;
const STAMP_PATTERN = /^(\d{15}):(\d{6}):(.+)$/;

/** Sello mínimo: pierde contra cualquier escritura real (datos anteriores al sync). */
export const ZERO_STAMP: Stamp = encodeStamp(0, 0, "0");

export const INITIAL_CLOCK: ClockState = { ms: 0, counter: 0 };

export function encodeStamp(ms: number, counter: number, deviceId: string): Stamp {
  return `${String(ms).padStart(MS_WIDTH, "0")}:${String(counter).padStart(COUNTER_WIDTH, "0")}:${deviceId}`;
}

export function parseStamp(stamp: Stamp): { ms: number; counter: number; deviceId: string } | null {
  const match = STAMP_PATTERN.exec(stamp);
  if (!match) return null;
  return { ms: Number(match[1]), counter: Number(match[2]), deviceId: match[3]! };
}

export function isStamp(value: unknown): value is Stamp {
  return typeof value === "string" && STAMP_PATTERN.test(value);
}

/** Siguiente estado del reloj para una escritura local en `now`. */
export function tick(state: ClockState, now: number): ClockState {
  if (now > state.ms) return { ms: now, counter: 0 };
  // Mismo milisegundo (o reloj de pared atrasado): se desempata con el contador.
  if (state.counter < MAX_COUNTER) return { ms: state.ms, counter: state.counter + 1 };
  return { ms: state.ms + 1, counter: 0 };
}

/** Adelanta el reloj local al recibir un sello remoto, para que la próxima escritura lo supere. */
export function receive(state: ClockState, stamp: Stamp, now: number): ClockState {
  const remote = parseStamp(stamp);
  if (!remote) return state;
  const ms = Math.max(state.ms, remote.ms, now);
  if (ms === state.ms && ms === remote.ms) return { ms, counter: Math.max(state.counter, remote.counter) };
  if (ms === state.ms) return state;
  if (ms === remote.ms) return { ms, counter: remote.counter };
  return { ms, counter: 0 };
}

export function stampOf(state: ClockState, deviceId: string): Stamp {
  return encodeStamp(state.ms, state.counter, deviceId);
}

/** Orden total de sellos; un sello ausente cuenta como el mínimo. */
export function compareStamps(a: Stamp | undefined, b: Stamp | undefined): number {
  const left = a ?? ZERO_STAMP;
  const right = b ?? ZERO_STAMP;
  return left < right ? -1 : left > right ? 1 : 0;
}

export function maxStamp(a: Stamp | undefined, b: Stamp | undefined): Stamp {
  return compareStamps(a, b) >= 0 ? (a ?? ZERO_STAMP) : (b ?? ZERO_STAMP);
}
