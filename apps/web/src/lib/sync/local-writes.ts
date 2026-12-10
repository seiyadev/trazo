import { type ClockState, INITIAL_CLOCK, receive, type Stamp, stampOf, tick } from "@trazo/shared";
import { nanoid } from "nanoid";

import { db } from "@/lib/db/schema";
import type { MetaRecord, OutboxKind, OutboxRecord } from "@/lib/db/types";

const DEVICE_ID_LENGTH = 10;

/** Tablas que toda escritura sincronizable debe incluir en su transacción. */
export function syncTables() {
  return [db.meta, db.outbox] as const;
}

export function outboxKey(kind: OutboxKind, id: string): string {
  return `${kind}:${id}`;
}

export function parseOutboxKey(key: string): { kind: OutboxKind; id: string } {
  const separator = key.indexOf(":");
  return { kind: key.slice(0, separator) as OutboxKind, id: key.slice(separator + 1) };
}

async function readClock(): Promise<{ deviceId: string; clock: ClockState }> {
  const [device, clock] = (await db.meta.bulkGet(["device", "clock"])) as [
    MetaRecord<"device"> | undefined,
    MetaRecord<"clock"> | undefined,
  ];
  return { deviceId: device?.value.id ?? nanoid(DEVICE_ID_LENGTH), clock: clock?.value ?? INITIAL_CLOCK };
}

/**
 * Siguiente sello HLC de este dispositivo. Debe correr dentro de una transacción con
 * `db.meta`: así dos pestañas nunca emiten el mismo sello.
 */
export async function nextStamp(now = Date.now()): Promise<Stamp> {
  const { deviceId, clock } = await readClock();
  const next = tick(clock, now);
  await db.meta.bulkPut([
    { key: "device", value: { id: deviceId } },
    { key: "clock", value: next },
  ]);
  return stampOf(next, deviceId);
}

/** Adelanta el reloj local tras recibir sellos remotos (la próxima escritura local los supera). */
export async function observeStamps(stamps: Iterable<Stamp>, now = Date.now()): Promise<void> {
  const { deviceId, clock } = await readClock();
  let next = clock;
  for (const stamp of stamps) next = receive(next, stamp, now);
  if (next === clock) return;
  await db.meta.bulkPut([
    { key: "device", value: { id: deviceId } },
    { key: "clock", value: next },
  ]);
}

/** Un sello para varios campos escritos a la vez. */
export async function stampFields<F extends string>(fields: readonly F[]): Promise<Record<F, Stamp>> {
  const stamp = await nextStamp();
  return Object.fromEntries(fields.map((field) => [field, stamp])) as Record<F, Stamp>;
}

/** Marca una entidad para subir. Dentro de una transacción con `db.outbox`. */
export async function enqueue(
  kind: OutboxKind,
  id: string,
  extra: Pick<OutboxRecord, "deleted" | "trashedClock" | "snapshot"> = {},
): Promise<void> {
  const key = outboxKey(kind, id);
  const existing = await db.outbox.get(key);
  await db.outbox.put({ key, seq: (existing?.seq ?? 0) + 1, changedAt: Date.now(), ...extra });
}
