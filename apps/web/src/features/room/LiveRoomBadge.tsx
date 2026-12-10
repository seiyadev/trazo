import { Loader2, Users } from "lucide-react";

import { island } from "@/features/editor/island";
import type { LiveRoomState } from "@/features/room/use-live-room";
import { useT } from "@/i18n";
import { cn } from "@/lib/cn";

/** "En vivo · N" (la sala con quien se está) o "Reconectando…". Texto e icono, no solo color. */
export function LiveRoomBadge({ state, compact }: { state: LiveRoomState; compact: boolean }) {
  const t = useT();
  if (state.phase === "ended") return null;
  const waiting = state.phase !== "live";
  // Uno mismo cuenta: "En vivo · 1" es estar solo en la sala.
  const label = waiting ? t.room.reconnecting : t.room.live(state.peers + 1);
  const Icon = waiting ? Loader2 : Users;

  return (
    <span
      role="status"
      data-testid="live-room-badge"
      data-phase={state.phase}
      data-peers={state.peers}
      className={cn(island, "flex items-center gap-1.5 px-2.5 font-mono text-label", waiting ? "text-fg-muted" : "text-success")}
    >
      <Icon size={14} strokeWidth={1.75} className={waiting ? "motion-safe:animate-spin" : undefined} aria-hidden />
      <span className={compact ? "sr-only" : undefined}>{label}</span>
    </span>
  );
}
