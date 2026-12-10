import { cn } from "@/lib/cn";
import { avatarColors, initials, type RoomMember } from "@/lib/room/members";

interface MemberAvatarProps {
  member: RoomMember;
  /** Se sigue su vista: se marca con el contorno de foco de la marca. */
  following?: boolean;
  className?: string;
}

/**
 * Iniciales en el color de la persona (el mismo de su puntero). Decorativo: el nombre está al lado
 * o en la etiqueta de quien lo contiene. Inactivo o en otra pestaña se ve más tenue.
 */
export function MemberAvatar({ member, following = false, className }: MemberAvatarProps) {
  const colors = avatarColors(member.color);
  return (
    <span
      aria-hidden
      data-state={member.state}
      className={cn(
        "inline-grid size-7 shrink-0 place-items-center rounded-full font-mono text-label font-medium select-none",
        !colors && "bg-surface-2 text-fg-default",
        member.state !== "active" && "opacity-50",
        following && "outline-2 outline-offset-1 outline-accent-bright",
        className,
      )}
      // Color de la sala (dato de cada quien), no del sistema de diseño: va en línea, como LabelChip.
      style={colors ? { backgroundColor: colors.background, color: colors.text } : undefined}
    >
      {initials(member.name)}
    </span>
  );
}
