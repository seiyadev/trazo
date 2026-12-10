import {
  compareElementOrder,
  elementWins,
  type Peer,
  type PeerIdentity,
  type Presence,
  type RoomSettings,
  type ServerMessage,
  type SyncElement,
  type ViewportBounds,
} from "@trazo/shared";

/** Una conexión dentro de la sala (el socket queda detrás, así la sala se prueba sin red). */
export interface RoomMember {
  readonly peer: PeerIdentity;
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
  settings: RoomSettings;
}

const INITIAL_PRESENCE: Presence = { state: "active", selectedElementIds: [] };

/**
 * Estado en memoria de una sala: los elementos del tablero (también los borrados, para el
 * merge), quién está dentro (con su presencia y a quién sigue) y lo que falta guardar. Sin E/S:
 * el hub persiste y transmite.
 */
export class LiveRoom {
  /** Solo lectura fuera de aquí: entrar y salir pasan por `add` y `remove`. */
  readonly members = new Set<RoomMember>();
  private readonly elements = new Map<string, SyncElement>();
  private pending = new Map<string, SyncElement>();
  private readonly presence = new Map<RoomMember, Presence>();
  /** Seguidor → a quién sigue. */
  private readonly following = new Map<RoomMember, RoomMember>();

  constructor(
    readonly info: RoomInfo,
    stored: readonly SyncElement[],
  ) {
    for (const element of stored) this.elements.set(element.id, element);
  }

  get id(): string {
    return this.info.id;
  }

  add(member: RoomMember): void {
    this.members.add(member);
    this.presence.set(member, INITIAL_PRESENCE);
  }

  /** Sale un miembro: deja de seguir y de ser seguido; a quien seguía le baja la cuenta. */
  remove(member: RoomMember): boolean {
    if (!this.members.delete(member)) return false;
    this.presence.delete(member);
    const followed = this.following.get(member);
    this.following.delete(member);
    // Quien lo seguía lo nota solo: Excalidraw deja de seguir a quien ya no está en la sala.
    for (const [follower, target] of this.following) if (target === member) this.following.delete(follower);
    if (followed && this.members.has(followed)) this.sendFollowers(followed);
    return true;
  }

  peers(): Peer[] {
    return [...this.members].map((member) => this.peerOf(member));
  }

  snapshotFor(member: RoomMember): ServerMessage {
    const visible = [...this.elements.values()].filter((element) => !element.isDeleted).sort(compareElementOrder);
    return {
      type: "snapshot",
      title: this.info.title,
      appState: this.info.appState,
      elements: visible,
      you: this.peerOf(member),
      peers: this.peers().filter((peer) => peer.id !== member.peer.id),
      settings: this.info.settings,
    };
  }

  /** El dueño cambió los ajustes (p. ej. imágenes de invitados): todos lo ven al momento. */
  updateSettings(settings: RoomSettings): void {
    this.info.settings = settings;
    this.broadcast({ type: "settings", settings });
  }

  setPresence(member: RoomMember, presence: Presence): void {
    if (!this.members.has(member)) return;
    this.presence.set(member, presence);
    this.broadcast({ type: "presence", peerId: member.peer.id, ...presence }, member);
  }

  /** Seguir a otro miembro (o a nadie con `null`); los seguidos se enteran de cuántos los siguen. */
  follow(follower: RoomMember, peerId: string | null): void {
    if (!this.members.has(follower)) return;
    const previous = this.following.get(follower);
    const target = peerId === null ? undefined : this.memberById(peerId);
    const next = target === follower ? undefined : target;
    if (next === previous) return;
    if (next) this.following.set(follower, next);
    else this.following.delete(follower);
    if (previous && this.members.has(previous)) this.sendFollowers(previous);
    if (next) this.sendFollowers(next);
  }

  /** Lo que ve un miembro va solo a quienes lo siguen. */
  relayViewport(from: RoomMember, bounds: ViewportBounds): void {
    for (const [follower, target] of this.following) {
      if (target === from) follower.send({ type: "viewport", peerId: from.peer.id, bounds });
    }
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

  private peerOf(member: RoomMember): Peer {
    return { ...member.peer, ...(this.presence.get(member) ?? INITIAL_PRESENCE) };
  }

  private memberById(peerId: string): RoomMember | undefined {
    for (const member of this.members) if (member.peer.id === peerId) return member;
    return undefined;
  }

  private sendFollowers(target: RoomMember): void {
    let count = 0;
    for (const followed of this.following.values()) if (followed === target) count += 1;
    target.send({ type: "followers", count });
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
