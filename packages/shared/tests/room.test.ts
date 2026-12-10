import { describe, expect, it } from "vitest";
import { fromSocketEvent, roomAuthSchema, roomClientEvents, roomTokenFromFragment, roomUrl, toSocketEvent } from "../src/index.js";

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

  it("maps server messages to socket.io events and back", () => {
    expect(toSocketEvent({ type: "poke", rev: 3 })).toEqual(["poke", { rev: 3 }]);
    expect(fromSocketEvent("poke", { rev: 3 })).toEqual({ type: "poke", rev: 3 });
    expect(fromSocketEvent("closed", { reason: "full" })).toEqual({ type: "closed", reason: "full" });
    expect(fromSocketEvent("closed", { reason: "nope" })).toBeNull();
    expect(fromSocketEvent("unknown", {})).toBeNull();
    expect(fromSocketEvent("poke", "garbage")).toBeNull();
  });
});
