import { boardRoomResponseSchema, pullResponseSchema, ROOM_TOKEN_HEADER, type RoomLink, roomLinkSchema, sharedFileResponseSchema, WS_CLOSE } from "@trazo/shared";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { RoomHub } from "../src/rooms/room-hub.js";
import { createTestApp, signInAsTestUser, TEST_ORIGIN, type TestApp } from "./helpers.js";
import { board, client, element, pushBody, stamp, uploadFile } from "./sync-fixtures.js";
import { TestSocket } from "./ws-client.js";

const COLOR = { background: "#a5d8ff", stroke: "#1971c2" };
const PERSIST_WAIT_MS = 4000;

describe("live rooms", () => {
  let testApp: TestApp;
  let wsUrl: string;
  let cookie: string;
  let api: ReturnType<typeof client>;
  const sockets: TestSocket[] = [];

  beforeAll(async () => {
    testApp = await createTestApp({ E2E_TEST_AUTH: "1" });
    await testApp.app.listen(0, "127.0.0.1");
    wsUrl = `ws://127.0.0.1:${(testApp.app.getHttpServer().address() as AddressInfo).port}/ws`;
  });

  afterAll(async () => {
    for (const socket of sockets.splice(0)) socket.close();
    await testApp.close();
  });

  beforeEach(async () => {
    for (const socket of sockets.splice(0)) socket.close();
    cookie = await signInAsTestUser(testApp.app, `r-${crypto.randomUUID().slice(0, 8)}`);
    api = client(testApp.app, cookie);
    await api
      .push(pushBody({ boards: [board("b1", { title: "Pizarra" })], scenes: [{ boardId: "b1", elements: [element("1", 1)] }] }))
      .expect(200);
  });

  const createRoom = async () => roomLinkSchema.parse((await api.post("/api/rooms", { boardId: "b1" }).expect(201)).body);

  async function open(headers: Record<string, string> = {}) {
    const socket = await TestSocket.open(wsUrl, { Origin: TEST_ORIGIN, ...headers });
    sockets.push(socket);
    return socket;
  }

  async function join(room: RoomLink, name: string, headers: Record<string, string> = {}) {
    const socket = await open(headers);
    socket.send({ type: "join", roomId: room.id, token: room.token, name, color: COLOR });
    return { socket, snapshot: await socket.next("snapshot") };
  }

  async function pulledElements() {
    const page = pullResponseSchema.parse((await api.pull({ since: 0 }).expect(200)).body);
    return page.elements.b1 ?? [];
  }

  it("keeps one active room per board for its owner", async () => {
    const room = await createRoom();
    expect(await createRoom()).toEqual(room);
    expect(boardRoomResponseSchema.parse((await api.get("/api/rooms?boardId=b1").expect(200)).body).room).toEqual(room);
    const intruder = client(testApp.app, await signInAsTestUser(testApp.app, `i-${crypto.randomUUID().slice(0, 8)}`));
    await intruder.post("/api/rooms", { boardId: "b1" }).expect(404);
    await intruder.delete(`/api/rooms/${room.id}`).expect(404);
    await request(testApp.app.getHttpServer()).get("/api/rooms?boardId=b1").expect(401);
  });

  it("lets a guest in with the token and marks the owner by its session", async () => {
    const room = await createRoom();
    const guest = await join(room, "Nutria");
    expect(guest.snapshot).toMatchObject({ title: "Pizarra", you: { name: "Nutria", isOwner: false }, peers: [] });
    expect(guest.snapshot.elements.map((e) => e.id)).toEqual(["1"]);

    const owner = await join(room, "Ana", { Cookie: cookie });
    expect(owner.snapshot.you.isOwner).toBe(true);
    expect(owner.snapshot.peers.map((peer) => peer.name)).toEqual(["Nutria"]);
    expect((await guest.socket.next("peers")).peers.map((peer) => peer.name).sort()).toEqual(["Ana", "Nutria"]);
  });

  it("refuses wrong tokens, other origins and invalid messages", async () => {
    const room = await createRoom();
    const wrong = await open();
    wrong.send({ type: "join", roomId: room.id, token: "nope", name: "X", color: COLOR });
    expect(await wrong.closed).toBe(WS_CLOSE.notFound);

    await expect(TestSocket.open(wsUrl, { Origin: "https://evil.example" })).rejects.toThrow("HTTP 403");

    const garbage = await open();
    garbage.sendRaw("not json");
    expect(await garbage.closed).toBe(WS_CLOSE.invalid);

    const early = await (await join(room, "Nutria")).socket;
    early.send({ type: "join", roomId: room.id, token: room.token, name: "Again", color: COLOR });
    early.send({ type: "elements", elements: [{ id: "x" }] });
    expect(await early.closed).toBe(WS_CLOSE.invalid);
  });

  it("relays edits and pointers between peers and saves them under the owner's rev", async () => {
    const room = await createRoom();
    const a = await join(room, "Nutria");
    const b = await join(room, "Ana", { Cookie: cookie });
    a.socket.send({ type: "elements", elements: [element("1", 2), element("2", 1)] });
    const relayed = await b.socket.next("elements");
    expect(relayed.elements.map((e) => [e.id, e.version])).toEqual([
      ["1", 2],
      ["2", 1],
    ]);
    a.socket.send({ type: "pointer", pointer: { x: 10, y: 20, tool: "pointer" }, button: "down" });
    expect(await b.socket.next("pointer")).toMatchObject({ peerId: a.snapshot.you.id, pointer: { x: 10, y: 20 }, button: "down" });

    await expect
      .poll(async () => (await pulledElements()).map((e) => [e.id, e.version]).sort(), { timeout: PERSIST_WAIT_MS })
      .toEqual([
        ["1", 2],
        ["2", 1],
      ]);
  });

  it("brings pushes from the owner's other devices into the room", async () => {
    const room = await createRoom();
    const guest = await join(room, "Nutria");
    await api.push(pushBody({ scenes: [{ boardId: "b1", elements: [element("1", 7)] }] })).expect(200);
    expect((await guest.socket.next("elements")).elements.map((e) => e.version)).toEqual([7]);
  });

  it("pokes the owner's sync connections when the account changes", async () => {
    const sync = await open({ Cookie: cookie });
    sync.send({ type: "sync" });
    await new Promise((resolve) => setTimeout(resolve, 100));
    await api.push(pushBody({ boards: [board("b2")] })).expect(200);
    expect((await sync.next("poke")).rev).toBeGreaterThan(0);

    const anonymous = await open();
    anonymous.send({ type: "sync" });
    expect(await anonymous.closed).toBe(WS_CLOSE.unauthorized);
  });

  it("closes the room for everyone when revoked or when the board is purged", async () => {
    const room = await createRoom();
    const guest = await join(room, "Nutria");
    guest.socket.send({ type: "elements", elements: [element("late", 1)] });
    await api.delete(`/api/rooms/${room.id}`).expect(204);
    expect(await guest.socket.next("closed")).toEqual({ type: "closed", reason: "revoked" });
    expect(await guest.socket.closed).toBe(WS_CLOSE.closed);
    // Lo pendiente se guarda antes de cerrar.
    expect((await pulledElements()).map((e) => e.id)).toContain("late");

    const next = await createRoom();
    const other = await join(next, "Nutria");
    const trashedClock = stamp(100);
    await api.push(pushBody({ boards: [board("b1", { trashedAt: 5000, clocks: { ...board("b1").clocks, trashedAt: trashedClock } })] })).expect(200);
    await api.push(pushBody({ purges: [{ boardId: "b1", trashedClock }] })).expect(200);
    expect(await other.socket.next("closed")).toEqual({ type: "closed", reason: "deleted" });
  });

  it("lets guests upload and fetch the room's images", async () => {
    const room = await createRoom();
    const guest = await join(room, "Nutria");
    const server = testApp.app.getHttpServer();
    const roomApi = {
      post: (path: string, body?: unknown) =>
        request(server).post(path).set("Origin", TEST_ORIGIN).set(ROOM_TOKEN_HEADER, room.token).send(body ?? {}),
      get: (path: string) => request(server).get(path).set(ROOM_TOKEN_HEADER, room.token),
    };
    await uploadFile(
      testApp.app,
      roomApi,
      "pic",
      new Uint8Array([9, 9]),
      `/api/public/rooms/${room.id}/files/upload-url`,
      (fileId) => `/api/public/rooms/${room.id}/files/${fileId}/commit`,
    );
    // Hasta que un elemento la use, la imagen no se sirve.
    await roomApi.get(`/api/public/rooms/${room.id}/files/pic`).expect(404);
    guest.socket.send({ type: "elements", elements: [element("img", 1, { type: "image", fileId: "pic" })] });
    await expect
      .poll(async () => (await roomApi.get(`/api/public/rooms/${room.id}/files/pic`)).status, { timeout: PERSIST_WAIT_MS })
      .toBe(200);
    const { url } = sharedFileResponseSchema.parse((await roomApi.get(`/api/public/rooms/${room.id}/files/pic`).expect(200)).body);
    expect(url).toContain("storage-memory");
    await request(server).get(`/api/public/rooms/${room.id}/files/pic`).set(ROOM_TOKEN_HEADER, "nope").expect(404);
  });
});

describe("shutdown", () => {
  it("closes open websockets and saves pending room edits before the database goes away", async () => {
    const app = await createTestApp({ E2E_TEST_AUTH: "1" });
    await app.app.listen(0, "127.0.0.1");
    const url = `ws://127.0.0.1:${(app.app.getHttpServer().address() as AddressInfo).port}/ws`;
    const cookie = await signInAsTestUser(app.app, "shutdown");
    const api = client(app.app, cookie);
    await api.push(pushBody({ boards: [board("b1")] })).expect(200);
    const room = roomLinkSchema.parse((await api.post("/api/rooms", { boardId: "b1" }).expect(201)).body);
    const socket = await TestSocket.open(url, { Origin: TEST_ORIGIN });
    socket.send({ type: "join", roomId: room.id, token: room.token, name: "Nutria", color: COLOR });
    await socket.next("snapshot");
    socket.send({ type: "elements", elements: [element("last", 1)] });
    await new Promise((resolve) => setTimeout(resolve, 100));

    const pending = app.app.get(RoomHub).live(room.id);
    expect(pending?.hasPending()).toBe(true);
    await app.close();
    expect(await socket.closed).toBeGreaterThan(0);
    expect(pending?.hasPending()).toBe(false);
  });
});
