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
