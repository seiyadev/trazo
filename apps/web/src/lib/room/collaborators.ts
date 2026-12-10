import type { Peer, Presence } from "@trazo/shared";

import type { Collaborator, SocketId, UserIdleState } from "@/lib/excalidraw/types";
import { cursorColorId } from "@/lib/room/cursor-color";
import { memberOf, type RoomMember } from "@/lib/room/members";
import type { RoomPointer } from "@/lib/room/room-session";

/**
 * Los demás de la sala en el formato de Excalidraw: cursores con nombre (más tenues si están
 * inactivos), su selección y a quién se puede seguir; la barra de trazo los muestra con `members()`.
 * Un puntero recibido se conserva mientras el par siga en la sala. Excalidraw ignora `color` y pinta
 * según el id: cada quien recibe uno que cae en su color (`cursorColorId`), calculado una vez.
 */
export class Collaborators {
  private peers: Peer[] = [];
  private readonly pointers = new Map<string, Pick<Collaborator, "pointer" | "button">>();
  private readonly colorIds = new Map<string, string>();

  setPeers(peers: readonly Peer[], selfId: string | null): void {
    this.peers = peers.filter((peer) => peer.id !== selfId);
    const ids = new Set(this.peers.map((peer) => peer.id));
    for (const id of this.pointers.keys()) if (!ids.has(id)) this.pointers.delete(id);
    for (const id of this.colorIds.keys()) if (!ids.has(id)) this.colorIds.delete(id);
    for (const peer of this.peers) {
      if (!this.colorIds.has(peer.id)) this.colorIds.set(peer.id, cursorColorId(peer.id, peer.color.background));
    }
  }

  setPointer(peerId: string, pointer: RoomPointer["pointer"], button: RoomPointer["button"]): boolean {
    if (!this.has(peerId)) return false;
    this.pointers.set(peerId, { pointer, button });
    return true;
  }

  setPresence(peerId: string, presence: Presence): boolean {
    const index = this.peers.findIndex((peer) => peer.id === peerId);
    if (index < 0) return false;
    this.peers[index] = { ...this.peers[index]!, ...presence };
    return true;
  }

  has(peerId: string): boolean {
    return this.peers.some((peer) => peer.id === peerId);
  }

  count(): number {
    return this.peers.length;
  }

  members(): RoomMember[] {
    return this.peers.map(memberOf);
  }

  toMap(): Map<SocketId, Collaborator> {
    return new Map(
      this.peers.map((peer) => [
        peer.id as SocketId,
        toCollaborator(peer, this.colorIds.get(peer.id) ?? peer.id, this.pointers.get(peer.id)),
      ]),
    );
  }
}

function toCollaborator(
  peer: Peer,
  colorId: string,
  pointer: Pick<Collaborator, "pointer" | "button"> | undefined,
): Collaborator {
  return {
    id: colorId,
    socketId: peer.id as SocketId,
    username: peer.name,
    color: peer.color,
    // Los valores de UserIdleState son los mismos textos del protocolo.
    userState: peer.state as UserIdleState,
    selectedElementIds: Object.fromEntries(peer.selectedElementIds.map((id) => [id, true as const])),
    ...pointer,
  };
}
