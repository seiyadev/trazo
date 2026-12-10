import { CirclePause, CloudCheck, CloudOff, RefreshCw, ServerOff, TriangleAlert, WifiOff } from "lucide-react";

import { useT } from "@/i18n";
import { cn } from "@/lib/cn";
import { type SyncPhase, useSyncStatus } from "@/lib/sync/sync-store";

const PHASE_ICON: Record<SyncPhase, typeof CloudCheck> = {
  off: CloudOff,
  idle: CloudCheck,
  syncing: RefreshCw,
  offline: WifiOff,
  unreachable: ServerOff,
  error: TriangleAlert,
  blocked: CirclePause,
};

/** Estado del sync con icono y texto (nunca solo color). */
export function SyncStatusLabel({ className, size = 14 }: { className?: string; size?: number }) {
  const t = useT();
  const phase = useSyncStatus((state) => state.phase);
  const Icon = PHASE_ICON[phase];
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)} data-testid="sync-status" data-phase={phase}>
      <Icon size={size} strokeWidth={1.75} aria-hidden className={cn(phase === "syncing" && "motion-safe:animate-spin")} />
      <span>{t.sync.status[phase]}</span>
    </span>
  );
}
