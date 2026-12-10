import type { Peer } from "@trazo/shared";

import type { Collaborator, SocketId } from "@/lib/excalidraw/types";
import type { RoomPointer } from "@/lib/room/room-session";

/**
 * Los demás de la sala en el formato de Excalidraw (avatares arriba y cursores con nombre).
 * Un puntero recibido se conserva mientras el par siga en la sala.
 */
export class Collaborators {
  private peers: Peer[] = [];
  private readonly pointers = new Map<string, Pick<Collaborator, "pointer" | "button">>();

  setPeers(peers: readonly Peer[], selfId: string | null): void {
    this.peers = peers.filter((peer) => peer.id !== selfId);
    const ids = new Set(this.peers.map((peer) => peer.id));
    for (const id of this.pointers.keys()) if (!ids.has(id)) this.pointers.delete(id);
  }

  setPointer(peerId: string, pointer: RoomPointer["pointer"], button: RoomPointer["button"]): boolean {
    if (!this.peers.some((peer) => peer.id === peerId)) return false;
    this.pointers.set(peerId, { pointer, button });
    return true;
  }

  count(): number {
    return this.peers.length;
  }

  toMap(): Map<SocketId, Collaborator> {
    return new Map(
      this.peers.map((peer) => [
        peer.id as SocketId,
        { id: peer.id, socketId: peer.id as SocketId, username: peer.name, color: peer.color, ...this.pointers.get(peer.id) },
      ]),
    );
  }
}
