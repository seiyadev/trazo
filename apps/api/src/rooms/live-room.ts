import { compareElementOrder, elementWins, type Peer, type ServerMessage, type SyncElement } from "@trazo/shared";

/** Una conexión dentro de la sala (el socket queda detrás, así la sala se prueba sin red). */
export interface RoomMember {
  readonly peer: Peer;
  send(message: ServerMessage): void;
  /** Corta la conexión sin reintento (la sala terminó). */
  close(): void;
}

export interface RoomInfo {
  id: string;
  ownerId: string;
  boardId: string;
  title: string;
  appState: Record<string, unknown>;
}

/**
 * Estado en memoria de una sala: los elementos del tablero (también los borrados, para el
 * merge), quién está dentro y lo que falta guardar. Sin E/S: el hub persiste y transmite.
 */
export class LiveRoom {
  readonly members = new Set<RoomMember>();
  private readonly elements = new Map<string, SyncElement>();
  private pending = new Map<string, SyncElement>();

  constructor(
    readonly info: RoomInfo,
    stored: readonly SyncElement[],
  ) {
    for (const element of stored) this.elements.set(element.id, element);
  }

  get id(): string {
    return this.info.id;
  }

  peers(): Peer[] {
    return [...this.members].map((member) => member.peer);
  }

  snapshotFor(member: RoomMember): ServerMessage {
    const visible = [...this.elements.values()].filter((element) => !element.isDeleted).sort(compareElementOrder);
    return {
      type: "snapshot",
      title: this.info.title,
      appState: this.info.appState,
      elements: visible,
      you: member.peer,
      peers: this.peers().filter((peer) => peer.id !== member.peer.id),
    };
  }

  /** Cambios de un miembro: lo que gana se guarda después y se manda a los demás. */
  applyFromMember(from: RoomMember, incoming: readonly SyncElement[]): SyncElement[] {
    const winners = this.merge(incoming);
    for (const element of winners) this.pending.set(element.id, element);
    if (winners.length) this.broadcast({ type: "elements", elements: winners }, from);
    return winners;
  }

  /** Cambios que ya están en la base (un push de otro dispositivo): solo se transmiten. */
  applyFromServer(incoming: readonly SyncElement[]): SyncElement[] {
    const winners = this.merge(incoming);
    if (winners.length) this.broadcast({ type: "elements", elements: winners });
    return winners;
  }

  hasPending(): boolean {
    return this.pending.size > 0;
  }

  takePending(): SyncElement[] {
    const out = [...this.pending.values()];
    this.pending = new Map();
    return out;
  }

  /** Un guardado falló: lo tomado vuelve a la cola salvo que ya haya algo más nuevo. */
  restorePending(elements: readonly SyncElement[]): void {
    for (const element of elements) {
      const queued = this.pending.get(element.id);
      if (!queued || elementWins(element, queued)) this.pending.set(element.id, element);
    }
  }

  referencesFile(fileId: string): boolean {
    for (const element of this.elements.values()) {
      if (!element.isDeleted && element.type === "image" && element.fileId === fileId) return true;
    }
    return false;
  }

  broadcast(message: ServerMessage, except?: RoomMember): void {
    for (const member of this.members) if (member !== except) member.send(message);
  }

  private merge(incoming: readonly SyncElement[]): SyncElement[] {
    const winners = new Map<string, SyncElement>();
    for (const element of incoming) {
      if (!elementWins(element, this.elements.get(element.id))) continue;
      this.elements.set(element.id, element);
      winners.set(element.id, element);
    }
    return [...winners.values()];
  }
}
