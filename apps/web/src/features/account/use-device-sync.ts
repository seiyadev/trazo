import { useEffect, useRef } from "react";
import { create } from "zustand";

import { dismissToast, toast } from "@/components/ui/toast";
import { refreshAccount, useAccount } from "@/features/account/account-store";
import { syncFailedDetail } from "@/features/account/sync-detail";
import { getMessages } from "@/i18n";
import { SyncRunner } from "@/lib/sync/runner";
import { getSyncMeta, prepareSync, resetSyncState, startFresh, wipeLocalData } from "@/lib/sync/state";
import { setSyncStatus, type SyncPhase, useSyncStatus } from "@/lib/sync/sync-store";
import { apiTransport } from "@/lib/sync/transport";

/** Sube cuando el usuario resuelve el conflicto de cuenta: el efecto vuelve a preparar el sync. */
const useSyncAttempt = create<{ attempt: number }>(() => ({ attempt: 0 }));
let activeRunner: SyncRunner | null = null;

export function syncNow(): void {
  activeRunner?.syncNow();
}

/** "Subirlos a esta cuenta": lo local pasa a ser de la cuenta con la que se entró. */
export async function adoptLocalData(userId: string): Promise<void> {
  await startFresh(userId);
  useSyncAttempt.setState(({ attempt }) => ({ attempt: attempt + 1 }));
}

/** "Borrarlos de este dispositivo": empezar limpio con la cuenta nueva. */
export async function replaceLocalData(userId: string): Promise<void> {
  await wipeLocalData();
  await startFresh(userId);
  useSyncAttempt.setState(({ attempt }) => ({ attempt: attempt + 1 }));
}

/**
 * Arranca el sync mientras haya cuenta (también sin conexión con el servidor: reintenta solo)
 * y lo detiene al cerrar sesión, olvidando su estado. Los tableros locales nunca se tocan.
 */
export function useDeviceSync(): void {
  const status = useAccount((state) => state.status);
  const userId = useAccount((state) => state.account?.id ?? null);
  const attempt = useSyncAttempt((state) => state.attempt);
  const active = (status === "signed-in" || status === "unreachable") && userId !== null;

  useEffect(() => {
    if (status !== "signed-out") return;
    void getSyncMeta().then((sync) => (sync ? resetSyncState() : undefined));
  }, [status]);

  useEffect(() => {
    if (!active || !userId) return;
    let cancelled = false;
    let runner: SyncRunner | null = null;
    void prepareSync(userId).then((result) => {
      if (cancelled) return;
      if (result === "different-user") {
        setSyncStatus({ phase: "blocked" });
        return;
      }
      runner = new SyncRunner(apiTransport, { onUnauthorized: () => void refreshAccount() });
      activeRunner = runner;
      runner.start();
    });
    return () => {
      cancelled = true;
      runner?.stop();
      if (activeRunner === runner) activeRunner = null;
      setSyncStatus({ phase: "off", error: null });
    };
  }, [active, userId, attempt]);

  useSyncErrorNotice();
}

/** Un error del servidor se avisa una vez con "Reintentar"; al recuperarse se confirma. */
function useSyncErrorNotice(): void {
  const phase = useSyncStatus((state) => state.phase);
  const toastId = useRef<string | null>(null);
  const previous = useRef<SyncPhase>(phase);

  useEffect(() => {
    const t = getMessages();
    if (phase === "error" && !toastId.current) {
      toastId.current = toast({
        title: t.sync.failed,
        description: syncFailedDetail(useSyncStatus.getState(), t),
        variant: "error",
        duration: Infinity,
        persistent: true,
        action: { label: t.common.retry, onClick: syncNow, altText: t.sync.syncNow },
      });
    } else if (phase === "idle" && toastId.current) {
      dismissToast(toastId.current);
      toastId.current = null;
      if (previous.current !== "idle") toast({ title: t.sync.recovered, variant: "success" });
    } else if (phase === "off" && toastId.current) {
      dismissToast(toastId.current);
      toastId.current = null;
    }
    previous.current = phase;
  }, [phase]);
}
