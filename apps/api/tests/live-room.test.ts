import type { ServerMessage } from "@trazo/shared";
import { describe, expect, it } from "vitest";
import { LiveRoom, type RoomMember } from "../src/rooms/live-room.js";
import { element } from "./sync-fixtures.js";

function member(id: string) {
  const inbox: ServerMessage[] = [];
  const value: RoomMember = {
    peer: { id, name: id, color: { background: "#fff", stroke: "#000" }, isOwner: false },
    send: (message) => inbox.push(message),
    close: () => {},
  };
  return { member: value, inbox };
}

const info = () => ({ id: "r1", ownerId: "u1", boardId: "b1", title: "Plan", appState: {}, settings: { guestImages: false } });

describe("LiveRoom", () => {
  it("sends a snapshot of the visible elements in canvas order, with the others as peers", () => {
    const room = new LiveRoom(info(), [element("2", 1), element("1", 1), element("gone", 2, { isDeleted: true })]);
    const a = member("a");
    const b = member("b");
    room.add(a.member);
    room.add(b.member);
    const snapshot = room.snapshotFor(a.member);
    expect(snapshot).toMatchObject({ type: "snapshot", title: "Plan", you: { id: "a" }, peers: [{ id: "b" }] });
    expect(snapshot.type === "snapshot" && snapshot.elements.map((e) => e.id)).toEqual(["1", "2"]);
  });

  it("keeps winning edits, relays them to the others and queues them to be saved", () => {
    const room = new LiveRoom(info(), [element("1", 3)]);
    const a = member("a");
    const b = member("b");
    room.add(a.member);
    room.add(b.member);
    const winners = room.applyFromMember(a.member, [element("1", 2), element("1", 4), element("new", 1)]);
    expect(winners.map((e) => [e.id, e.version])).toEqual([
      ["1", 4],
      ["new", 1],
    ]);
    expect(a.inbox).toEqual([]);
    expect(b.inbox).toEqual([{ type: "elements", elements: winners }]);
    expect(room.takePending().map((e) => e.id)).toEqual(["1", "new"]);
    expect(room.hasPending()).toBe(false);
  });

  it("relays changes that are already saved to everyone without queueing them", () => {
    const room = new LiveRoom(info(), []);
    const a = member("a");
    room.add(a.member);
    room.applyFromServer([element("1", 1)]);
    expect(a.inbox).toHaveLength(1);
    expect(room.hasPending()).toBe(false);
    room.applyFromServer([element("1", 1)]);
    expect(a.inbox).toHaveLength(1);
  });

  it("puts a failed save back unless something newer is queued", () => {
    const room = new LiveRoom(info(), []);
    const a = member("a");
    room.applyFromMember(a.member, [element("1", 1), element("2", 1)]);
    const batch = room.takePending();
    room.applyFromMember(a.member, [element("1", 5)]);
    room.restorePending(batch);
    expect(
      room
        .takePending()
        .map((e) => [e.id, e.version])
        .sort(),
    ).toEqual([
      ["1", 5],
      ["2", 1],
    ]);
  });

  it("knows which images it uses", () => {
    const room = new LiveRoom(info(), [
      element("img", 1, { type: "image", fileId: "f1" }),
      element("old", 2, { type: "image", fileId: "f2", isDeleted: true }),
    ]);
    expect(room.referencesFile("f1")).toBe(true);
    expect(room.referencesFile("f2")).toBe(false);
  });

  it("shares presence: the snapshot carries it and changes reach the others", () => {
    const room = new LiveRoom(info(), []);
    const a = member("a");
    const b = member("b");
    room.add(a.member);
    room.add(b.member);
    expect(room.snapshotFor(b.member)).toMatchObject({ peers: [{ id: "a", state: "active", selectedElementIds: [] }] });

    room.setPresence(a.member, { state: "idle", selectedElementIds: ["1"] });
    expect(a.inbox).toEqual([]);
    expect(b.inbox).toEqual([{ type: "presence", peerId: "a", state: "idle", selectedElementIds: ["1"] }]);
    expect(room.snapshotFor(b.member)).toMatchObject({ peers: [{ id: "a", state: "idle", selectedElementIds: ["1"] }] });
  });

  it("tells members how many follow them and sends a viewport only to its followers", () => {
    const room = new LiveRoom(info(), []);
    const [a, b, c] = [member("a"), member("b"), member("c")];
    for (const m of [a, b, c]) room.add(m.member);

    room.follow(b.member, "a");
    room.follow(c.member, "a");
    expect(a.inbox).toEqual([
      { type: "followers", count: 1 },
      { type: "followers", count: 2 },
    ]);
    room.relayViewport(a.member, [0, 0, 100, 50]);
    expect(b.inbox).toEqual([{ type: "viewport", peerId: "a", bounds: [0, 0, 100, 50] }]);
    expect(c.inbox).toEqual([{ type: "viewport", peerId: "a", bounds: [0, 0, 100, 50] }]);

    // Cambiar de seguido avisa a los dos; seguirse a sí mismo o a alguien que no está es no seguir.
    room.follow(c.member, "b");
    expect(a.inbox.at(-1)).toEqual({ type: "followers", count: 1 });
    expect(b.inbox.at(-1)).toEqual({ type: "followers", count: 1 });
    room.follow(c.member, "c");
    expect(b.inbox.at(-1)).toEqual({ type: "followers", count: 0 });
    room.follow(b.member, "ghost");
    expect(a.inbox.at(-1)).toEqual({ type: "followers", count: 0 });
    room.relayViewport(a.member, [1, 1, 2, 2]);
    expect(b.inbox.filter((m) => m.type === "viewport")).toHaveLength(1);
  });

  it("drops a leaving member's follow links", () => {
    const room = new LiveRoom(info(), []);
    const [a, b, c] = [member("a"), member("b"), member("c")];
    for (const m of [a, b, c]) room.add(m.member);
    room.follow(b.member, "a");
    room.follow(a.member, "c");

    expect(room.remove(b.member)).toBe(true);
    expect(a.inbox.at(-1)).toEqual({ type: "followers", count: 0 });
    room.remove(c.member);
    room.relayViewport(c.member, [0, 0, 1, 1]);
    expect(a.inbox.some((m) => m.type === "viewport")).toBe(false);
    expect(room.remove(c.member)).toBe(false);
    expect(room.peers().map((peer) => peer.id)).toEqual(["a"]);
  });

  it("sends the settings in the snapshot and tells everyone when they change", () => {
    const room = new LiveRoom(info(), []);
    const a = member("a");
    room.add(a.member);
    expect(room.snapshotFor(a.member)).toMatchObject({ settings: { guestImages: false } });
    room.updateSettings({ guestImages: true });
    expect(a.inbox).toEqual([{ type: "settings", settings: { guestImages: true } }]);
    expect(room.snapshotFor(a.member)).toMatchObject({ settings: { guestImages: true } });
  });
});
