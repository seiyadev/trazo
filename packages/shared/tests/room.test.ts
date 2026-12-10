import { describe, expect, it } from "vitest";
import {
  fromSocketEvent,
  ROOM_MAX_SELECTION,
  roomAuthSchema,
  roomClientEvents,
  roomTokenFromFragment,
  roomUrl,
  toSocketEvent,
} from "../src/index.js";

describe("room links and messages", () => {
  it("puts the room token in the fragment", () => {
    const url = roomUrl("https://trazo.example", "r1", "k/1");
    expect(url).toBe("https://trazo.example/r/r1#k=k%2F1");
    expect(roomTokenFromFragment(new URL(url).hash)).toBe("k/1");
    expect(roomTokenFromFragment("#t=other")).toBeNull();
  });

  it("validates the handshake and client events", () => {
    const color = { background: "#a5d8ff", stroke: "#1971c2" };
    expect(roomAuthSchema.safeParse({ roomId: "r", token: "t", name: "  Nutria  ", color }).data).toMatchObject({ name: "Nutria" });
    expect(roomAuthSchema.safeParse({ roomId: "r", token: "t", name: "   ", color }).success).toBe(false);
    expect(roomAuthSchema.safeParse(undefined).success).toBe(false);
    expect(roomClientEvents.pointer.safeParse({ pointer: { x: 1, y: Infinity, tool: "pointer" }, button: "up" }).success).toBe(false);
    expect(roomClientEvents.elements.safeParse({ elements: [{ id: "a" }] }).success).toBe(false);
  });

  it("validates presence, follow and viewport events", () => {
    expect(roomClientEvents.presence.safeParse({ state: "idle", selectedElementIds: ["a", "b"] }).success).toBe(true);
    expect(roomClientEvents.presence.safeParse({ state: "asleep", selectedElementIds: [] }).success).toBe(false);
    const tooMany = Array.from({ length: ROOM_MAX_SELECTION + 1 }, (_, i) => `el-${i}`);
    expect(roomClientEvents.presence.safeParse({ state: "active", selectedElementIds: tooMany }).success).toBe(false);
    expect(roomClientEvents.follow.safeParse({ peerId: null }).success).toBe(true);
    expect(roomClientEvents.follow.safeParse({}).success).toBe(false);
    expect(roomClientEvents.viewport.safeParse({ bounds: [0, 0, 800, 600] }).success).toBe(true);
    expect(roomClientEvents.viewport.safeParse({ bounds: [0, 0, 800] }).success).toBe(false);
    expect(roomClientEvents.viewport.safeParse({ bounds: [0, 0, NaN, 600] }).success).toBe(false);
  });

  it("maps presence, followers and viewport messages", () => {
    expect(fromSocketEvent("presence", { peerId: "p", state: "away", selectedElementIds: [] })).toEqual({
      type: "presence",
      peerId: "p",
      state: "away",
      selectedElementIds: [],
    });
    expect(fromSocketEvent("followers", { count: 2 })).toEqual({ type: "followers", count: 2 });
    expect(fromSocketEvent("settings", { settings: { guestImages: true } })).toEqual({ type: "settings", settings: { guestImages: true } });
    expect(fromSocketEvent("settings", { settings: {} })).toBeNull();
    expect(fromSocketEvent("followers", { count: -1 })).toBeNull();
    expect(fromSocketEvent("viewport", { peerId: "p", bounds: [1, 2, 3, 4] })).toEqual({
      type: "viewport",
      peerId: "p",
      bounds: [1, 2, 3, 4],
    });
  });

  it("maps server messages to socket.io events and back", () => {
    expect(toSocketEvent({ type: "poke", rev: 3 })).toEqual(["poke", { rev: 3 }]);
    expect(fromSocketEvent("poke", { rev: 3 })).toEqual({ type: "poke", rev: 3 });
    expect(fromSocketEvent("closed", { reason: "full" })).toEqual({ type: "closed", reason: "full" });
    expect(fromSocketEvent("closed", { reason: "nope" })).toBeNull();
    expect(fromSocketEvent("unknown", {})).toBeNull();
    expect(fromSocketEvent("poke", "garbage")).toBeNull();
  });
});
