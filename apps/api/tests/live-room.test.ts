import type { ServerMessage } from "@trazo/shared";
import { describe, expect, it } from "vitest";
import { LiveRoom, type RoomMember } from "../src/rooms/live-room.js";
import { element } from "./sync-fixtures.js";

function member(id: string) {
  const inbox: ServerMessage[] = [];
  const closed: number[] = [];
  const value: RoomMember = {
    peer: { id, name: id, color: { background: "#fff", stroke: "#000" }, isOwner: false },
    send: (message) => inbox.push(message),
    close: (code) => closed.push(code),
  };
  return { member: value, inbox, closed };
}

const info = { id: "r1", ownerId: "u1", boardId: "b1", title: "Plan", appState: {} };

describe("LiveRoom", () => {
  it("sends a snapshot of the visible elements in canvas order, with the others as peers", () => {
    const room = new LiveRoom(info, [element("2", 1), element("1", 1), element("gone", 2, { isDeleted: true })]);
    const a = member("a");
    const b = member("b");
    room.members.add(a.member).add(b.member);
    const snapshot = room.snapshotFor(a.member);
    expect(snapshot).toMatchObject({ type: "snapshot", title: "Plan", you: { id: "a" }, peers: [{ id: "b" }] });
    expect(snapshot.type === "snapshot" && snapshot.elements.map((e) => e.id)).toEqual(["1", "2"]);
  });

  it("keeps winning edits, relays them to the others and queues them to be saved", () => {
    const room = new LiveRoom(info, [element("1", 3)]);
    const a = member("a");
    const b = member("b");
    room.members.add(a.member).add(b.member);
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
    const room = new LiveRoom(info, []);
    const a = member("a");
    room.members.add(a.member);
    room.applyFromServer([element("1", 1)]);
    expect(a.inbox).toHaveLength(1);
    expect(room.hasPending()).toBe(false);
    room.applyFromServer([element("1", 1)]);
    expect(a.inbox).toHaveLength(1);
  });

  it("puts a failed save back unless something newer is queued", () => {
    const room = new LiveRoom(info, []);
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
    const room = new LiveRoom(info, [
      element("img", 1, { type: "image", fileId: "f1" }),
      element("old", 2, { type: "image", fileId: "f2", isDeleted: true }),
    ]);
    expect(room.referencesFile("f1")).toBe(true);
    expect(room.referencesFile("f2")).toBe(false);
  });
});
