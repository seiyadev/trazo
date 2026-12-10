import { Loader2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { containKeyboard } from "@/components/ui/layer";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { islandButton } from "@/features/editor/island";
import { avatarSlots, type RailLayout } from "@/features/editor/rail-layout";
import { MemberAvatar } from "@/features/room/MemberAvatar";
import type { LiveRoomState } from "@/features/room/use-live-room";
import { useT } from "@/i18n";
import { cn } from "@/lib/cn";
import { avatarStack, type RoomMember } from "@/lib/room/members";

interface RoomPresenceProps {
  state: LiveRoomState;
  layout: RailLayout;
  /** Seguir la vista de alguien (`null`: dejar de seguir). */
  onFollow: (member: RoomMember | null) => void;
}

/** Separa el anillo de cada avatar del de al lado, como una pila de fichas. */
const STACKED = "ring-2 ring-(--island-bg-color)";

/**
 * La sala en la barra: "En vivo" y los avatares de los demás, encimados como en Google Docs. Al
 * tocarla se abre quién está, con su estado y "Seguir". Texto e iconos, nunca solo color.
 */
export function RoomPresence({ state, layout, onFollow }: RoomPresenceProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  if (state.phase === "ended") return null;

  const waiting = state.phase !== "live";
  const people = state.members.length + 1;
  const { shown, hidden } = avatarStack(state.members, avatarSlots(layout));
  // Sin nadie más no hay avatares: el texto evita una isla con solo un punto.
  const showLabel = layout.labels || state.members.length === 0;

  const follow = (member: RoomMember | null) => {
    onFollow(member);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid="room-presence"
          data-phase={state.phase}
          data-people={people}
          aria-label={waiting ? t.room.reconnecting : t.room.presence.trigger(people)}
          className={cn(islandButton, "flex shrink-0 items-center gap-2 px-2.5 font-mono text-label whitespace-nowrap")}
        >
          {waiting ? (
            <Loader2 size={14} strokeWidth={1.75} className="text-fg-muted motion-safe:animate-spin" aria-hidden />
          ) : (
            <span className="size-2 shrink-0 rounded-full bg-success" aria-hidden />
          )}
          {showLabel ? (
            <span className={waiting ? "text-fg-muted" : "text-success"}>
              {waiting ? t.room.reconnecting : t.room.presence.live}
            </span>
          ) : null}
          {shown.length > 0 ? (
            <span className="flex items-center" aria-hidden>
              {shown.map((member, index) => (
                <MemberAvatar
                  key={member.id}
                  member={member}
                  following={member.id === state.following}
                  className={cn(STACKED, index > 0 && "-ml-1.5")}
                />
              ))}
              {hidden > 0 ? (
                <span
                  className={cn(
                    STACKED,
                    "-ml-1.5 inline-grid size-7 place-items-center rounded-full bg-surface-2 font-mono text-label text-fg-default",
                  )}
                >
                  {t.room.presence.more(hidden)}
                </span>
              ) : null}
            </span>
          ) : null}
        </button>
      </PopoverTrigger>
      {/* Sobre el lienzo: las teclas de la lista no deben llegar a los atajos de Excalidraw. */}
      <PopoverContent align="end" className="p-2" data-testid="room-presence-list" onKeyDown={containKeyboard()}>
        <PopoverTitle className="px-2 pt-1 pb-2 font-sans text-body-sm font-medium">{t.room.presence.title(people)}</PopoverTitle>
        {waiting ? <p className="px-2 pb-2 text-body-sm text-fg-muted">{t.room.reconnecting}</p> : null}
        <ul className="grid gap-0.5">
          {state.self ? <MemberRow member={state.self} you /> : null}
          {state.members.map((member) => {
            const following = member.id === state.following;
            return (
              <MemberRow
                key={member.id}
                member={member}
                following={following}
                onFollow={() => follow(following ? null : member)}
              />
            );
          })}
        </ul>
        {state.members.length === 0 ? <p className="px-2 pt-1 pb-2 text-body-sm text-fg-muted">{t.room.presence.alone}</p> : null}
      </PopoverContent>
    </Popover>
  );
}

interface MemberRowProps {
  member: RoomMember;
  you?: boolean;
  following?: boolean;
  onFollow?: () => void;
}

function MemberRow({ member, you = false, following = false, onFollow }: MemberRowProps) {
  const t = useT();
  // La presencia propia no vuelve por la sala: de uno mismo solo se dice si abrió la sala.
  const details = [member.isOwner ? t.room.presence.owner : null, you ? null : t.room.presence.state[member.state]]
    .filter((part) => part !== null)
    .join(" · ");

  return (
    <li className="flex min-h-11 items-center gap-3 rounded-xl px-2 py-1.5" data-testid="room-member" data-you={you || undefined}>
      <MemberAvatar member={member} following={following} className="size-8" />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-body-sm font-medium text-fg-default">
          <span className="truncate">{member.name}</span>
          {you ? (
            <span className="shrink-0 rounded-control bg-surface-2 px-1.5 font-mono text-label text-fg-muted">
              {t.room.presence.you}
            </span>
          ) : null}
        </p>
        {details ? <p className="truncate font-mono text-label text-fg-muted">{details}</p> : null}
      </div>
      {onFollow ? (
        <Button variant={following ? "primary" : "outline"} size="sm" className="shrink-0" onClick={onFollow}>
          {following ? t.room.presence.unfollow : t.room.presence.follow}
          <span className="sr-only">{t.room.presence.target(member.name)}</span>
        </Button>
      ) : null}
    </li>
  );
}
