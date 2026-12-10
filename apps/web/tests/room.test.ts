import { type Peer, ROOM_MAX_ELEMENTS_PER_MESSAGE, ROOM_POINTER_INTERVAL_MS, type ServerMessage, WS_CLOSE } from "@trazo/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { enUS } from "@/i18n/messages/en-US";
import { esMX } from "@/i18n/messages/es-MX";
import { Collaborators } from "@/lib/room/collaborators";
import { COLLABORATOR_COLORS, guestIdentity } from "@/lib/room/identity";
import { FILE_MAX_ATTEMPTS, FILE_RETRY_MS, RoomFiles } from "@/lib/room/room-files";
import { type RoomHandlers, RoomSession } from "@/lib/room/room-session";
import { chunkElements, SceneTracker } from "@/lib/room/scene-tracker";
import { ReconnectingSocket, type SocketLike, socketUrl } from "@/lib/room/socket";
import { openPokeChannel } from "@/lib/sync/poke";

class FakeSocket implements SocketLike {
  readyState = 0;
  sent: unknown[] = [];
  onopen: SocketLike["onopen"] = null;
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.({});
  }
  receive(message: ServerMessage | string) {
    this.onmessage?.({ data: typeof message === "string" ? message : JSON.stringify(message) });
  }
  drop(code = 1006) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

function socketFactory() {
  const sockets: FakeSocket[] = [];
  return {
    sockets,
    create: () => {
      const socket = new FakeSocket();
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

const peer = (id: string): Peer => ({ id, name: id, color: { background: "#fff", stroke: "#000" }, isOwner: false });

describe("socket", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("builds the ws url from the page origin", () => {
    expect(socketUrl({ protocol: "https:", host: "trazo.seiyadev.com" })).toBe("wss://trazo.seiyadev.com/ws");
    expect(socketUrl({ protocol: "http:", host: "localhost:8080" })).toBe("ws://localhost:8080/ws");
  });

  it("says hello on every connection and reconnects with growing waits", () => {
    const factory = socketFactory();
    const connection = vi.fn();
    const socket = new ReconnectingSocket({ url: "ws://x/ws", hello: () => ({ type: "sync" }), onMessage: () => {}, onConnection: connection, createSocket: factory.create });
    factory.last().open();
    expect(factory.last().sent).toEqual([{ type: "sync" }]);
    expect(socket.send({ type: "sync" })).toBe(true);

    factory.last().drop();
    expect(connection).toHaveBeenLastCalledWith(false);
    expect(socket.send({ type: "sync" })).toBe(false);
    vi.advanceTimersByTime(999);
    expect(factory.sockets).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(factory.sockets).toHaveLength(2);
    factory.last().drop();
    vi.advanceTimersByTime(1999);
    expect(factory.sockets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(factory.sockets).toHaveLength(3);
    socket.stop();
    factory.last().drop();
    vi.advanceTimersByTime(60_000);
    expect(factory.sockets).toHaveLength(3);
  });

  it("stops on a final close code and ignores invalid messages", () => {
    const factory = socketFactory();
    const final = vi.fn();
    const onMessage = vi.fn();
    new ReconnectingSocket({ url: "ws://x/ws", hello: () => ({ type: "sync" }), onMessage, onFinalClose: final, createSocket: factory.create });
    factory.last().open();
    factory.last().receive("nope");
    factory.last().receive(JSON.stringify({ type: "unknown" }));
    expect(onMessage).not.toHaveBeenCalled();
    factory.last().drop(WS_CLOSE.notFound);
    expect(final).toHaveBeenCalledWith(WS_CLOSE.notFound);
    vi.advanceTimersByTime(60_000);
    expect(factory.sockets).toHaveLength(1);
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
      onConnection: vi.fn(),
      onEnd: vi.fn(),
    } satisfies RoomHandlers;
    let now = 1000;
    const session = new RoomSession({
      url: "ws://x/ws",
      roomId: "r1",
      token: "t",
      identity: { name: "Nutria azul", color: { background: "#a5d8ff", stroke: "#1971c2" } },
      handlers,
      createSocket: factory.create,
      now: () => now,
    });
    factory.last().open();
    const snapshot: ServerMessage = { type: "snapshot", title: "T", appState: {}, elements: [el("1", 1)], you: peer("me"), peers: [] };
    return { factory, handlers, session, snapshot, advance: (ms: number) => (now += ms) };
  }

  it("joins with the token and identity", () => {
    const { factory } = setup();
    expect(factory.last().sent[0]).toEqual({
      type: "join",
      roomId: "r1",
      token: "t",
      name: "Nutria azul",
      color: { background: "#a5d8ff", stroke: "#1971c2" },
    });
  });

  it("does not echo what it received and resends local work after a reconnect", () => {
    const { factory, handlers, session, snapshot } = setup();
    factory.last().receive(snapshot);
    expect(handlers.onSnapshot).toHaveBeenCalledOnce();
    factory.last().receive({ type: "elements", elements: [el("2", 3)] });
    expect(handlers.onElements).toHaveBeenCalledWith([el("2", 3)]);

    expect(session.sendScene([el("1", 1), el("2", 3)])).toEqual([]);
    expect(session.sendScene([el("1", 2), el("2", 3)]).map((e) => e.id)).toEqual(["1"]);
    expect(factory.last().sent.at(-1)).toEqual({ type: "elements", elements: [el("1", 2)] });

    // Sin conexión nada cuenta como enviado; el snapshot al volver dice qué falta.
    factory.last().drop();
    expect(session.sendScene([el("1", 3)])).toEqual([]);
    vi.advanceTimersByTime(1000);
    factory.last().open();
    factory.last().receive({ ...snapshot, elements: [el("1", 2)] } as ServerMessage);
    expect(session.sendScene([el("1", 3)]).map((e) => e.version)).toEqual([3]);
  });

  it("throttles pointer moves but never clicks", () => {
    const { factory, session, advance } = setup();
    const pointer = { x: 1, y: 2, tool: "pointer" as const };
    session.sendPointer(pointer, "up");
    session.sendPointer(pointer, "up");
    session.sendPointer(pointer, "down");
    advance(ROOM_POINTER_INTERVAL_MS);
    session.sendPointer(pointer, "up");
    expect(factory.last().sent.filter((m) => (m as { type: string }).type === "pointer")).toHaveLength(3);
  });

  it("reports peers, pointers and how the room ended", () => {
    const { factory, handlers, session } = setup();
    factory.last().receive({ type: "peers", peers: [peer("a")] });
    factory.last().receive({ type: "pointer", peerId: "a", pointer: { x: 1, y: 1, tool: "laser" }, button: "down" });
    expect(handlers.onPeers).toHaveBeenCalledWith([peer("a")]);
    expect(handlers.onPointer).toHaveBeenCalledWith("a", { x: 1, y: 1, tool: "laser" }, "down");
    factory.last().receive({ type: "closed", reason: "revoked" });
    expect(handlers.onEnd).toHaveBeenCalledWith("revoked");
    expect(session.sendScene([el("9", 1)])).toEqual([]);
  });

  it.each([
    [WS_CLOSE.full, "full"],
    [WS_CLOSE.notFound, "not-found"],
    [WS_CLOSE.closed, "revoked"],
  ] as const)("maps close code %i to %s", (code, reason) => {
    const { factory, handlers } = setup();
    factory.last().drop(code);
    expect(handlers.onEnd).toHaveBeenCalledWith(reason);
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
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", { location: { protocol: "http:", host: "localhost:8080" } });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("asks for one pull per burst of pokes", () => {
    const factory = socketFactory();
    const onPoke = vi.fn();
    const close = openPokeChannel(onPoke, factory.create);
    factory.last().open();
    expect(factory.last().sent).toEqual([{ type: "sync" }]);
    factory.last().receive({ type: "poke", rev: 1 });
    factory.last().receive({ type: "poke", rev: 2 });
    vi.advanceTimersByTime(300);
    expect(onPoke).toHaveBeenCalledOnce();
    factory.last().receive({ type: "poke", rev: 3 });
    close();
    vi.advanceTimersByTime(300);
    expect(onPoke).toHaveBeenCalledOnce();
  });
});
