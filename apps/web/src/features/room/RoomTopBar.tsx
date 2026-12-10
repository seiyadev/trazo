import { ArrowLeft, CopyPlus } from "lucide-react";

import { island, islandButton } from "@/features/editor/island";
import { LiveRoomBadge } from "@/features/room/LiveRoomBadge";
import type { LiveRoomState } from "@/features/room/use-live-room";
import { useT } from "@/i18n";
import { cn } from "@/lib/cn";

interface RoomTopBarProps {
  title: string;
  state: LiveRoomState;
  compact: boolean;
  onBack: () => void;
  onSaveCopy: () => void;
}

/** Barra del invitado (sobre el canvas, como la del editor): volver, en vivo, título y copia. */
export function RoomTopBar({ title, state, compact, onBack, onSaveCopy }: RoomTopBarProps) {
  const t = useT();

  return (
    <div className="flex items-center gap-2" data-testid="room-top-bar">
      <button
        type="button"
        onClick={onBack}
        aria-label={compact ? t.common.boards : undefined}
        className={cn(islandButton, "flex items-center gap-1.5 font-mono text-label", compact ? "w-9 justify-center" : "px-3")}
      >
        <ArrowLeft size={14} strokeWidth={1.75} aria-hidden />
        {compact ? null : t.common.boards}
      </button>
      <LiveRoomBadge state={state} compact={compact} />
      <span
        className={cn(
          island,
          "max-w-[min(36vw,280px)] truncate px-3 font-display text-body-sm leading-9 font-medium text-fg-default",
        )}
      >
        {title}
      </span>
      <button
        type="button"
        onClick={onSaveCopy}
        aria-label={compact ? t.room.guest.saveCopy : undefined}
        className={cn(islandButton, "flex items-center gap-1.5 font-mono text-label", compact ? "w-9 justify-center" : "px-3")}
      >
        <CopyPlus size={14} strokeWidth={1.75} aria-hidden />
        {compact ? null : t.room.guest.saveCopy}
      </button>
    </div>
  );
}
