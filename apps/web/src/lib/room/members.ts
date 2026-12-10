import type { Peer } from "@trazo/shared";

import { normalizeHex, readableTextOn } from "@/lib/labels/colors";

/** Quien está en la sala, como lo muestra la barra: sin selección ni puntero, que cambian a cada rato. */
export interface RoomMember {
  id: string;
  name: string;
  color: Peer["color"];
  isOwner: boolean;
  state: Peer["state"];
}

export function memberOf(peer: Peer): RoomMember {
  return { id: peer.id, name: peer.name, color: peer.color, isOwner: peer.isOwner, state: peer.state };
}

/** Misma gente con la misma presencia: evita volver a pintar la barra por cada cambio de selección. */
export function sameMembers(a: readonly RoomMember[], b: readonly RoomMember[]): boolean {
  return (
    a.length === b.length &&
    a.every((member, index) => {
      const other = b[index]!;
      return (
        member.id === other.id &&
        member.name === other.name &&
        member.state === other.state &&
        member.isOwner === other.isOwner &&
        member.color.background === other.color.background &&
        member.color.stroke === other.color.stroke
      );
    })
  );
}

const MAX_INITIALS = 2;

/** "Nutria azul" → "NA"; un solo nombre → su primera letra. Por grafemas: un emoji cuenta como uno. */
export function initials(name: string): string {
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const firstGrapheme = (word: string) => segmenter.segment(word)[Symbol.iterator]().next().value?.segment ?? "";
  const words = name.trim().split(/\s+/).filter(Boolean).slice(0, MAX_INITIALS);
  return words.map(firstGrapheme).join("").toLocaleUpperCase() || "?";
}

export interface AvatarStack<T> {
  shown: T[];
  /** Cuántos quedan fuera, para el "+N". */
  hidden: number;
}

/**
 * Los avatares que caben en `slots` lugares. Si no caben todos, el último lugar es el "+N":
 * nunca se muestra "+1" en vez de la persona que habría cabido.
 */
export function avatarStack<T>(members: readonly T[], slots: number): AvatarStack<T> {
  if (members.length <= slots) return { shown: [...members], hidden: 0 };
  const shown = members.slice(0, Math.max(slots - 1, 0));
  return { shown, hidden: members.length - shown.length };
}

/**
 * Colores del avatar: el fondo de quien es (dato de la sala, como el color de su puntero) y negro
 * o blanco encima, el que más contraste. `null` si el color no es un hex válido.
 */
export function avatarColors(color: RoomMember["color"]): { background: string; text: string } | null {
  const background = normalizeHex(color.background);
  return background ? { background, text: readableTextOn(background) } : null;
}
