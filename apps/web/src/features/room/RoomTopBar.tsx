import { ArrowLeft, CopyPlus } from "lucide-react";

import { island, islandButton } from "@/features/editor/island";
import { type RailLayout, railTitleWidth } from "@/features/editor/rail-layout";
import { RoomPresence } from "@/features/room/RoomPresence";
import type { LiveRoomState } from "@/features/room/use-live-room";
import { useT } from "@/i18n";
import { cn } from "@/lib/cn";
import type { RoomMember } from "@/lib/room/members";

interface RoomTopBarProps {
  title: string;
  state: LiveRoomState;
  layout: RailLayout;
  onBack: () => void;
  onSaveCopy: () => void;
  onFollow: (member: RoomMember | null) => void;
}

/** Barra del invitado (como la del editor, junto a las herramientas o en su fila): volver, sala, título y copia. */
export function RoomTopBar({ title, state, layout, onBack, onSaveCopy, onFollow }: RoomTopBarProps) {
  const t = useT();
  const compact = !layout.labels;

  return (
    <div className="flex min-w-0 items-center gap-2 whitespace-nowrap" data-testid="room-top-bar" data-placement={layout.placement}>
      <button
        type="button"
        onClick={onBack}
        aria-label={compact ? t.common.boards : undefined}
        className={cn(islandButton, "flex shrink-0 items-center gap-1.5 font-mono text-label", compact ? "w-9 justify-center" : "px-3")}
      >
        <ArrowLeft size={14} strokeWidth={1.75} aria-hidden />
        {compact ? null : t.common.boards}
      </button>
      <RoomPresence state={state} layout={layout} onFollow={onFollow} />
      <span
        className={cn(
          island,
          "min-w-0 truncate px-3 font-display text-body-sm leading-9 font-medium text-fg-default",
          railTitleWidth(layout),
        )}
      >
        {title}
      </span>
      <button
        type="button"
        onClick={onSaveCopy}
        aria-label={compact ? t.room.guest.saveCopy : undefined}
        className={cn(islandButton, "flex shrink-0 items-center gap-1.5 font-mono text-label", compact ? "w-9 justify-center" : "px-3")}
      >
        <CopyPlus size={14} strokeWidth={1.75} aria-hidden />
        {compact ? null : t.room.guest.saveCopy}
      </button>
    </div>
  );
}
