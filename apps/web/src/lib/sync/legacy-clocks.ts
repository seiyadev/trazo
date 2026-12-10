import { encodeStamp, type Stamp } from "@trazo/shared";

/** Dispositivo de los sellos de datos anteriores al sync: pierden ante cualquier edición posterior. */
const LEGACY_DEVICE = "legacy";

/** Relojes para datos sin sello (migración a v2, respaldos viejos), fechados a cuando cambiaron. */
export function legacyClocks<F extends string>(fields: readonly F[], ms: number): Record<F, Stamp> {
  const stamp = encodeStamp(Math.max(0, Math.floor(ms)), 0, LEGACY_DEVICE);
  return Object.fromEntries(fields.map((field) => [field, stamp])) as Record<F, Stamp>;
}
