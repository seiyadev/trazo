import {
  type Peer,
  ROOM_MAX_ELEMENTS_PER_MESSAGE,
  ROOM_NAMESPACE,
  ROOM_POINTER_INTERVAL_MS,
  ROOM_PRESENCE_INTERVAL_MS,
  ROOM_SCENE_INTERVAL_MS,
  ROOM_VIEWPORT_INTERVAL_MS,
  type ServerMessage,
  SYNC_NAMESPACE,
  toSocketEvent,
} from "@trazo/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { enUS } from "@/i18n/messages/en-US";
import { esMX } from "@/i18n/messages/es-MX";
import { AppError } from "@/lib/errors";
import { Collaborators } from "@/lib/room/collaborators";
import { imageElementIds, imageFileIds } from "@/lib/room/guest-images";
import { COLLABORATOR_COLORS, guestIdentity } from "@/lib/room/identity";
import { IDLE_AFTER_MS, IdleTracker } from "@/lib/room/idle";
import { FILE_MAX_ATTEMPTS, FILE_RETRY_MS, RoomFiles } from "@/lib/room/room-files";
import { type RoomHandlers, RoomSession } from "@/lib/room/room-session";
import { chunkElements, SceneTracker } from "@/lib/room/scene-tracker";
import { onServerMessage, type RealtimeSocket, SERVER_DISCONNECT } from "@/lib/room/socket";
import { TrailingThrottle } from "@/lib/room/throttle";
import { openPokeChannel } from "@/lib/sync/poke";

type Listener = (...args: never[]) => void;

/** socket.io falso: guarda lo emitido y deja simular conexión, mensajes y cortes. */
class FakeSocket implements RealtimeSocket {
  connected = false;
  active = true;
  emitted: [string, unknown][] = [];
  readonly volatile = {
    emit: (event: string, payload: unknown) => {
      if (this.connected) this.emitted.push([event, payload]);
    },
  };
  private readonly listeners = new Map<string, Listener[]>();
  private readonly anyListeners: ((event: string, payload: unknown) => void)[] = [];

  readonly namespace: string;
  readonly auth?: Record<string, unknown>;

  constructor(namespace: string, auth?: Record<string, unknown>) {
    this.namespace = namespace;
    this.auth = auth;
  }

  on(event: string, listener: Listener) {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
    return this;
  }
  onAny(listener: (event: string, payload: unknown) => void) {
    this.anyListeners.push(listener);
    return this;
  }
  emit(event: string, payload: unknown) {
    this.emitted.push([event, payload]);
    return this;
  }
  disconnect() {
    const wasConnected = this.connected;
    this.active = false;
    this.connected = false;
    if (wasConnected) this.fire("disconnect", "io client disconnect");
    return this;
  }
  connect() {
    this.connected = true;
    this.fire("connect");
  }
  receive(message: ServerMessage) {
    this.receiveRaw(...toSocketEvent(message));
  }
  receiveRaw(event: string, payload: unknown) {
    for (const listener of this.anyListeners) listener(event, payload);
  }
  /** Corte: por la red ("transport close") o del servidor (`SERVER_DISCONNECT`). */
  drop(reason = "transport close") {
    this.connected = false;
    if (reason === SERVER_DISCONNECT) this.active = false;
    this.fire("disconnect", reason);
  }
  /** El servidor rechazó el handshake (`active` queda en false) o la red falló (sigue activo). */
  fail(message: string, active: boolean) {
    this.active = active;
    this.fire("connect_error", new Error(message));
  }
  sentOf(event: string) {
    return this.emitted.filter(([name]) => name === event).map(([, payload]) => payload);
  }
  private fire(event: string, ...args: unknown[]) {
    for (const listener of this.listeners.get(event) ?? []) (listener as (...values: unknown[]) => void)(...args);
  }
}

function socketFactory() {
  const sockets: FakeSocket[] = [];
  return {
    sockets,
    create: (namespace: string, auth?: Record<string, unknown>) => {
      const socket = new FakeSocket(namespace, auth);
      sockets.push(socket);
      return socket;
    },
    last: () => sockets[sockets.length - 1]!,
  };
}

const el = (id: string, version: number, extra: Record<string, unknown> = {}) => ({
  id,
  type: "rectangle",
  version,
  versionNonce: version,
  isDeleted: false,
  index: `a${id}`,
  ...extra,
});

const peer = (id: string, extra: Partial<Peer> = {}): Peer => ({
  id,
  name: id,
  color: { background: "#fff", stroke: "#000" },
  isOwner: false,
  state: "active",
  selectedElementIds: [],
  ...extra,
});

describe("socket", () => {
  it("passes on valid server messages only", () => {
    const socket = new FakeSocket("/rooms");
    const listener = vi.fn();
    onServerMessage(socket, listener);
    socket.receiveRaw("peers", { peers: [peer("a")] });
    socket.receiveRaw("peers", "nope");
    socket.receiveRaw("unknown", {});
    expect(listener).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenCalledWith({ type: "peers", peers: [peer("a")] });
  });
});

describe("scene tracker", () => {
  it("sends only what changed since it was last sent or received", () => {
    const tracker = new SceneTracker();
    expect(tracker.changes([el("1", 1), el("2", 1)]).map((e) => e.id)).toEqual(["1", "2"]);
    tracker.remember([el("1", 1), el("2", 1)]);
    expect(tracker.changes([el("1", 1), el("2", 2), el("3", 1)]).map((e) => e.id)).toEqual(["2", "3"]);
    tracker.clear();
    expect(tracker.changes([el("1", 1)])).toHaveLength(1);
  });

  it("splits big sends by count and by size, skipping elements over the limit", () => {
    const many = Array.from({ length: ROOM_MAX_ELEMENTS_PER_MESSAGE + 1 }, (_, i) => el(String(i), 1));
    expect(chunkElements(many).map((chunk) => chunk.length)).toEqual([ROOM_MAX_ELEMENTS_PER_MESSAGE, 1]);
    const size = JSON.stringify(el("1", 1)).length;
    expect(chunkElements([el("1", 1), el("2", 1), el("3", 1)], size * 2 + 1).map((chunk) => chunk.length)).toEqual([2, 1]);
    expect(chunkElements([el("big", 1, { text: "x".repeat(100) }), el("1", 1)], size + 10)).toEqual([[el("1", 1)]]);
    // Bytes, no caracteres: "é" ocupa dos.
    expect(chunkElements([el("1", 1, { text: "é".repeat(20) })], size + 30)).toEqual([]);
  });
});

const NO_GUEST_IMAGES = { guestImages: false };

describe("room session", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup() {
    const factory = socketFactory();
    const handlers = {
      onSnapshot: vi.fn(),
      onElements: vi.fn(),
      onPeers: vi.fn(),
      onPointer: vi.fn(),
      onPresence: vi.fn(),
      onViewport: vi.fn(),
      onSettings: vi.fn(),
      onConnection: vi.fn(),
      onSent: vi.fn(),
      onEnd: vi.fn(),
    } satisfies RoomHandlers;
    let now = 1000;
    const session = new RoomSession({
      roomId: "r1",
      token: "t",
      identity: { name: "Nutria azul", color: { background: "#a5d8ff", stroke: "#1971c2" } },
      handlers,
      createSocket: factory.create,
      now: () => now,
    });
    const socket = factory.last();
    socket.connect();
    const snapshot: ServerMessage = { type: "snapshot", title: "T", appState: {}, elements: [el("1", 1)], you: peer("me"), peers: [], settings: NO_GUEST_IMAGES };
    return { socket, handlers, session, snapshot, advance: (ms: number) => (now += ms) };
  }

  it("joins with the token and identity in the handshake", () => {
    const { socket } = setup();
    expect(socket.namespace).toBe(ROOM_NAMESPACE);
    expect(socket.auth).toEqual({ roomId: "r1", token: "t", name: "Nutria azul", color: { background: "#a5d8ff", stroke: "#1971c2" } });
  });

  it("does not echo what it received and resends local work after a reconnect", () => {
    const { socket, handlers, session, snapshot } = setup();
    session.sendScene([el("1", 5)]);
    expect(socket.sentOf("elements")).toEqual([]);

    socket.receive(snapshot);
    expect(handlers.onSnapshot).toHaveBeenCalledOnce();
    socket.receive({ type: "elements", elements: [el("2", 3)] });
    expect(handlers.onElements).toHaveBeenCalledWith([el("2", 3)]);

    session.sendScene([el("1", 1), el("2", 3)]);
    expect(socket.sentOf("elements")).toEqual([]);
    session.sendScene([el("1", 2), el("2", 3)]);
    expect(socket.sentOf("elements")).toEqual([{ elements: [el("1", 2)] }]);
    expect(handlers.onSent).toHaveBeenLastCalledWith([el("1", 2)]);

    // Sin conexión nada cuenta como enviado; el snapshot al volver dice qué falta.
    socket.drop();
    expect(handlers.onConnection).toHaveBeenLastCalledWith(false);
    session.sendScene([el("1", 3)]);
    vi.advanceTimersByTime(ROOM_SCENE_INTERVAL_MS);
    expect(socket.sentOf("elements")).toHaveLength(1);
    socket.connect();
    socket.receive({ ...snapshot, elements: [el("1", 2)] } as ServerMessage);
    session.sendScene([el("1", 3)]);
    expect(socket.sentOf("elements").at(-1)).toEqual({ elements: [el("1", 3)] });
  });

  it("sends scene changes at most once per interval, always the latest", () => {
    const { socket, handlers, session, snapshot } = setup();
    socket.receive(snapshot);
    session.sendScene([el("1", 2)]);
    session.sendScene([el("1", 3)]);
    session.sendScene([el("1", 4), el("5", 1)]);
    expect(socket.sentOf("elements")).toHaveLength(1);
    vi.advanceTimersByTime(ROOM_SCENE_INTERVAL_MS - 1);
    expect(socket.sentOf("elements")).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(socket.sentOf("elements").at(-1)).toEqual({ elements: [el("1", 4), el("5", 1)] });
    expect(handlers.onSent).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(ROOM_SCENE_INTERVAL_MS * 3);
    expect(socket.sentOf("elements")).toHaveLength(2);
  });

  it("throttles pointer moves but never clicks, and only once in the room", () => {
    const { socket, session, snapshot, advance } = setup();
    const pointer = { x: 1, y: 2, tool: "pointer" as const };
    session.sendPointer(pointer, "down");
    socket.receive(snapshot);
    session.sendPointer(pointer, "up");
    session.sendPointer(pointer, "up");
    session.sendPointer(pointer, "down");
    advance(ROOM_POINTER_INTERVAL_MS);
    session.sendPointer(pointer, "up");
    expect(socket.sentOf("pointer")).toHaveLength(3);
  });

  it("reports peers, pointers and how the room ended", () => {
    const { socket, handlers, session, snapshot } = setup();
    socket.receive(snapshot);
    socket.receive({ type: "peers", peers: [peer("a")] });
    socket.receive({ type: "pointer", peerId: "a", pointer: { x: 1, y: 1, tool: "laser" }, button: "down" });
    expect(handlers.onPeers).toHaveBeenCalledWith([peer("a")]);
    expect(handlers.onPointer).toHaveBeenCalledWith("a", { x: 1, y: 1, tool: "laser" }, "down");
    socket.receive({ type: "closed", reason: "full" });
    expect(handlers.onEnd).toHaveBeenCalledWith("full");
    expect(socket.active).toBe(false);
    socket.drop(SERVER_DISCONNECT);
    expect(handlers.onEnd).toHaveBeenCalledOnce();
    session.sendScene([el("9", 1)]);
    expect(socket.sentOf("elements")).toEqual([]);
  });

  it("ends when the server refuses the handshake or cuts the connection, and waits out network errors", () => {
    const refused = setup();
    refused.socket.fail("not-found", false);
    expect(refused.handlers.onEnd).toHaveBeenCalledWith("not-found");

    const cut = setup();
    cut.socket.drop(SERVER_DISCONNECT);
    expect(cut.handlers.onEnd).toHaveBeenCalledWith("not-found");

    const flaky = setup();
    flaky.socket.fail("websocket error", true);
    flaky.socket.drop();
    expect(flaky.handlers.onConnection).toHaveBeenLastCalledWith(false);
    expect(flaky.handlers.onEnd).not.toHaveBeenCalled();
    flaky.session.stop();
    expect(flaky.socket.active).toBe(false);
    expect(flaky.handlers.onEnd).not.toHaveBeenCalled();
  });
});

describe("room session presence and follow", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function joined() {
    const factory = socketFactory();
    const handlers = {
      onSnapshot: vi.fn(),
      onElements: vi.fn(),
      onPeers: vi.fn(),
      onPointer: vi.fn(),
      onPresence: vi.fn(),
      onViewport: vi.fn(),
      onSettings: vi.fn(),
      onConnection: vi.fn(),
      onSent: vi.fn(),
      onEnd: vi.fn(),
    } satisfies RoomHandlers;
    const session = new RoomSession({
      roomId: "r1",
      token: "t",
      identity: { name: "Nutria", color: { background: "#a5d8ff", stroke: "#1971c2" } },
      handlers,
      createSocket: factory.create,
    });
    const socket = factory.last();
    socket.connect();
    const snapshot: ServerMessage = { type: "snapshot", title: "T", appState: {}, elements: [], you: peer("me"), peers: [peer("a")], settings: NO_GUEST_IMAGES };
    socket.receive(snapshot);
    return { socket, handlers, session, snapshot };
  }

  it("sends presence only when it changes, at most once per interval, and again after a reconnect", () => {
    const { socket, session, snapshot } = joined();
    session.sendPresence({ state: "active", selectedElementIds: [] });
    expect(socket.sentOf("presence")).toEqual([]);
    session.sendPresence({ state: "active", selectedElementIds: ["1"] });
    session.sendPresence({ state: "active", selectedElementIds: ["1", "2"] });
    session.sendPresence({ state: "idle", selectedElementIds: ["1", "2"] });
    expect(socket.sentOf("presence")).toEqual([{ state: "active", selectedElementIds: ["1"] }]);
    vi.advanceTimersByTime(ROOM_PRESENCE_INTERVAL_MS);
    expect(socket.sentOf("presence").at(-1)).toEqual({ state: "idle", selectedElementIds: ["1", "2"] });

    // Conexión nueva: la sala la cree activa y sin selección, así que se manda otra vez.
    socket.drop();
    socket.connect();
    socket.receive(snapshot);
    vi.advanceTimersByTime(ROOM_PRESENCE_INTERVAL_MS);
    expect(socket.sentOf("presence")).toHaveLength(3);
  });

  it("passes on others' presence", () => {
    const { socket, handlers } = joined();
    socket.receive({ type: "presence", peerId: "a", state: "away", selectedElementIds: ["x"] });
    expect(handlers.onPresence).toHaveBeenCalledWith("a", { state: "away", selectedElementIds: ["x"] });
  });

  it("sends the viewport only while someone follows, starting with the current one", () => {
    const { socket, session } = joined();
    session.sendViewport([0, 0, 100, 100]);
    expect(socket.sentOf("viewport")).toEqual([]);

    socket.receive({ type: "followers", count: 1 });
    expect(socket.sentOf("viewport")).toEqual([{ bounds: [0, 0, 100, 100] }]);
    session.sendViewport([0, 0, 100, 100]);
    session.sendViewport([10, 0, 110, 100]);
    session.sendViewport([20, 0, 120, 100]);
    vi.advanceTimersByTime(ROOM_VIEWPORT_INTERVAL_MS);
    expect(socket.sentOf("viewport")).toEqual([{ bounds: [0, 0, 100, 100] }, { bounds: [20, 0, 120, 100] }]);

    socket.receive({ type: "followers", count: 0 });
    vi.advanceTimersByTime(ROOM_VIEWPORT_INTERVAL_MS);
    session.sendViewport([30, 0, 130, 100]);
    vi.advanceTimersByTime(ROOM_VIEWPORT_INTERVAL_MS);
    expect(socket.sentOf("viewport")).toHaveLength(2);
  });

  it("follows one peer at a time and applies only that peer's viewport", () => {
    const { socket, handlers, session } = joined();
    session.follow("a");
    session.follow("a");
    expect(socket.sentOf("follow")).toEqual([{ peerId: "a" }]);
    socket.receive({ type: "viewport", peerId: "b", bounds: [0, 0, 1, 1] });
    socket.receive({ type: "viewport", peerId: "a", bounds: [5, 5, 50, 50] });
    expect(handlers.onViewport).toHaveBeenCalledExactlyOnceWith([5, 5, 50, 50]);

    // Excalidraw avisa "dejar de seguir a b" después de "seguir a a": no corta el seguimiento.
    session.unfollow("b");
    session.unfollow("a");
    expect(socket.sentOf("follow")).toEqual([{ peerId: "a" }, { peerId: null }]);
  });
});

describe("idle tracker", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("goes idle after a quiet while, away while hidden, and active again with activity", () => {
    const changes: string[] = [];
    const tracker = new IdleTracker((state) => changes.push(state));
    vi.advanceTimersByTime(IDLE_AFTER_MS / 2);
    tracker.activity();
    vi.advanceTimersByTime(IDLE_AFTER_MS / 2);
    expect(tracker.current()).toBe("active");
    vi.advanceTimersByTime(IDLE_AFTER_MS / 2);
    expect(changes).toEqual(["idle"]);

    tracker.activity();
    tracker.visibility(true);
    tracker.activity();
    expect(tracker.current()).toBe("away");
    vi.advanceTimersByTime(IDLE_AFTER_MS * 2);
    tracker.visibility(false);
    expect(changes).toEqual(["idle", "active", "away", "active"]);
    tracker.stop();
  });
});

describe("trailing throttle", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("sends the first value at once and the latest after the interval", () => {
    const sent: number[] = [];
    const throttle = new TrailingThrottle<number>(100, (value) => (sent.push(value), true));
    throttle.push(1);
    throttle.push(2);
    throttle.push(3);
    expect(sent).toEqual([1]);
    vi.advanceTimersByTime(100);
    expect(sent).toEqual([1, 3]);
    vi.advanceTimersByTime(100);
    throttle.push(4);
    expect(sent).toEqual([1, 3, 4]);
    throttle.push(5);
    throttle.cancel();
    vi.advanceTimersByTime(100);
    expect(sent).toEqual([1, 3, 4]);
  });

  it("does not wait after a value that was not sent", () => {
    const sent: number[] = [];
    const throttle = new TrailingThrottle<number>(100, (value) => value > 1 && (sent.push(value), true));
    throttle.push(1);
    throttle.push(2);
    expect(sent).toEqual([2]);
  });
});

describe("collaborators", () => {
  it("lists the others with their last pointer", () => {
    const collaborators = new Collaborators();
    collaborators.setPeers([peer("me"), peer("a"), peer("b")], "me");
    expect(collaborators.count()).toBe(2);
    expect(collaborators.setPointer("a", { x: 1, y: 2, tool: "pointer" }, "up")).toBe(true);
    expect(collaborators.setPointer("ghost", { x: 1, y: 2, tool: "pointer" }, "up")).toBe(false);
    const map = collaborators.toMap();
    expect([...map.keys()]).toEqual(["a", "b"]);
    expect(map.get("a" as never)).toMatchObject({ username: "a", pointer: { x: 1, y: 2 }, button: "up" });
    collaborators.setPeers([peer("b")], "me");
    collaborators.setPeers([peer("a"), peer("b")], "me");
    expect(collaborators.toMap().get("a" as never)?.pointer).toBeUndefined();
  });

  it("shows each one's selection and activity", () => {
    const collaborators = new Collaborators();
    collaborators.setPeers([peer("a", { state: "idle", selectedElementIds: ["1"] })], "me");
    expect(collaborators.toMap().get("a" as never)).toMatchObject({ userState: "idle", selectedElementIds: { "1": true } });
    expect(collaborators.setPresence("a", { state: "away", selectedElementIds: ["2", "3"] })).toBe(true);
    expect(collaborators.setPresence("ghost", { state: "away", selectedElementIds: [] })).toBe(false);
    expect(collaborators.toMap().get("a" as never)).toMatchObject({
      userState: "away",
      selectedElementIds: { "2": true, "3": true },
    });
  });
});

describe("guest identity", () => {
  it("pairs a translated name with the matching color", () => {
    const names = esMX.room.names;
    const identity = guestIdentity(names, () => 0);
    expect(identity).toEqual({ name: `${names.animals[0]} ${names.colors[0]}`, color: { ...COLLABORATOR_COLORS[0] } });
    expect(guestIdentity(enUS.room.names, () => 0).name).toBe("Blue Otter");
    expect(names.colors).toHaveLength(COLLABORATOR_COLORS.length);
    expect(enUS.room.names.colors).toHaveLength(COLLABORATOR_COLORS.length);
  });
});

describe("room files", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const image = (fileId: string) => el(fileId, 1, { type: "image", fileId });

  it("fetches missing images once and retries while they are not uploaded", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(new Blob([new Uint8Array([1])], { type: "image/png" }));
    const onFile = vi.fn();
    const files = new RoomFiles({ fetch, upload: vi.fn() }, onFile);
    files.load([image("f1"), image("f1"), image("have")], (id) => id === "have");
    files.load([image("f1")], () => false);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(FILE_RETRY_MS);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(onFile).toHaveBeenCalledWith(expect.objectContaining({ id: "f1", mimeType: "image/png" }));
  });

  it("gives up after a while so a later change can ask again", async () => {
    const fetch = vi.fn().mockResolvedValue(null);
    const files = new RoomFiles({ fetch, upload: vi.fn() }, vi.fn());
    files.load([image("f1")], () => false);
    await vi.advanceTimersByTimeAsync(FILE_RETRY_MS * FILE_MAX_ATTEMPTS);
    expect(fetch).toHaveBeenCalledTimes(FILE_MAX_ATTEMPTS);
    files.load([image("f1")], () => false);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(FILE_MAX_ATTEMPTS + 1);
    files.stop();
  });

  it("stops on a final rejection and says so once; retries other failures on the next change", async () => {
    const upload = vi
      .fn()
      .mockRejectedValueOnce(new AppError("room/images-quota"))
      .mockRejectedValueOnce(new AppError("server/unavailable"))
      .mockResolvedValue(undefined);
    const onRejected = vi.fn();
    const files = new RoomFiles({ fetch: vi.fn(), upload }, vi.fn(), onRejected);
    const dataURL = "data:image/png;base64,AQ==";
    const binary = {
      full: { id: "full", mimeType: "image/png", dataURL, created: 1 },
      flaky: { id: "flaky", mimeType: "image/png", dataURL, created: 1 },
    } as never;
    files.upload([image("full")], binary);
    await vi.advanceTimersByTimeAsync(0);
    files.upload([image("full")], binary);
    await vi.advanceTimersByTimeAsync(0);
    expect(onRejected).toHaveBeenCalledExactlyOnceWith("full", "room/images-quota");

    files.upload([image("flaky")], binary);
    await vi.advanceTimersByTimeAsync(0);
    files.upload([image("flaky")], binary);
    await vi.advanceTimersByTimeAsync(0);
    expect(upload.mock.calls.map(([id]) => id)).toEqual(["full", "flaky", "flaky"]);
    expect(onRejected).toHaveBeenCalledOnce();
  });

  it("uploads images it sent, once", async () => {
    const upload = vi.fn().mockResolvedValue(undefined);
    const files = new RoomFiles({ fetch: vi.fn(), upload }, vi.fn());
    const dataURL = "data:image/png;base64,AQ==";
    const binary = { f1: { id: "f1", mimeType: "image/png", dataURL, created: 1 } } as never;
    files.upload([image("f1"), image("missing")], binary);
    files.upload([image("f1")], binary);
    await vi.advanceTimersByTimeAsync(0);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload.mock.calls[0]![0]).toBe("f1");
  });
});

describe("sync poke channel", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("asks for one pull per burst of pokes", () => {
    const factory = socketFactory();
    const onPoke = vi.fn();
    const close = openPokeChannel(onPoke, factory.create);
    const socket = factory.last();
    expect(socket.namespace).toBe(SYNC_NAMESPACE);
    socket.connect();
    socket.receive({ type: "poke", rev: 1 });
    socket.receive({ type: "poke", rev: 2 });
    vi.advanceTimersByTime(300);
    expect(onPoke).toHaveBeenCalledOnce();
    socket.receive({ type: "poke", rev: 3 });
    close();
    vi.advanceTimersByTime(300);
    expect(onPoke).toHaveBeenCalledOnce();
    expect(socket.active).toBe(false);
  });
});

describe("guest images", () => {
  const image = (id: string, fileId: string, isDeleted = false) => el(id, 1, { type: "image", fileId, isDeleted });

  it("finds the visible images whose file matches", () => {
    const scene = [image("a", "known"), image("b", "new"), image("c", "new", true), el("d", 1)];
    expect(imageElementIds(scene, (fileId) => fileId !== "known")).toEqual(["b"]);
  });

  it("lists the files images use, deleted ones included", () => {
    expect(imageFileIds([image("a", "f1"), image("b", "f2", true), el("c", 1)])).toEqual(["f1", "f2"]);
  });
});

describe("room session settings", () => {
  it("passes the owner's changes to the room's settings on", () => {
    const factory = socketFactory();
    const onSettings = vi.fn();
    const handlers = {
      onSnapshot: vi.fn(),
      onElements: vi.fn(),
      onPeers: vi.fn(),
      onPointer: vi.fn(),
      onPresence: vi.fn(),
      onViewport: vi.fn(),
      onSettings,
      onConnection: vi.fn(),
      onSent: vi.fn(),
      onEnd: vi.fn(),
    } satisfies RoomHandlers;
    const session = new RoomSession({
      roomId: "r1",
      token: "t",
      identity: { name: "Nutria", color: { background: "#a5d8ff", stroke: "#1971c2" } },
      handlers,
      createSocket: factory.create,
    });
    const socket = factory.last();
    socket.connect();
    socket.receive({ type: "snapshot", title: "T", appState: {}, elements: [], you: peer("me"), peers: [], settings: NO_GUEST_IMAGES });
    expect(handlers.onSnapshot).toHaveBeenCalledWith(expect.objectContaining({ settings: NO_GUEST_IMAGES }));
    socket.receive({ type: "settings", settings: { guestImages: true } });
    expect(onSettings).toHaveBeenCalledExactlyOnceWith({ guestImages: true });
    session.stop();
  });
});
