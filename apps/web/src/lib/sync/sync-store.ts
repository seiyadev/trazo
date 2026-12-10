import { create } from "zustand";

import type { AppErrorCode } from "@/lib/errors";

/**
 * - `off`: sin cuenta (o sync detenido).
 * - `idle`: sincronizado.
 * - `syncing`: pasada en curso.
 * - `offline`: sin red o sin servidor; reintenta solo.
 * - `error`: el servidor rechazó algo; reintenta con espera creciente.
 * - `blocked`: este dispositivo sincronizaba con otra cuenta; decide el usuario.
 */
export type SyncPhase = "off" | "idle" | "syncing" | "offline" | "error" | "blocked";

export interface SyncStatus {
  phase: SyncPhase;
  lastSyncedAt: number | null;
  error: AppErrorCode | null;
}

export const useSyncStatus = create<SyncStatus>(() => ({ phase: "off", lastSyncedAt: null, error: null }));

export function setSyncStatus(patch: Partial<SyncStatus>): void {
  useSyncStatus.setState(patch);
}

/** Espera a que termine bien una pasada empezada después de `after`; `false` si se agota el tiempo. */
export function waitForSync(after: number, timeoutMs: number): Promise<boolean> {
  const done = ({ phase, lastSyncedAt }: SyncStatus) => phase === "idle" && lastSyncedAt !== null && lastSyncedAt >= after;
  if (done(useSyncStatus.getState())) return Promise.resolve(true);
  return new Promise((resolve) => {
    const finish = (result: boolean) => {
      clearTimeout(timer);
      unsubscribe();
      resolve(result);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    const unsubscribe = useSyncStatus.subscribe((state) => {
      if (done(state)) finish(true);
    });
  });
}
