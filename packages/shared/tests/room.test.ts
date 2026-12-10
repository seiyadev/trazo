import { describe, expect, it } from "vitest";
import { clientMessageSchema, roomTokenFromFragment, roomUrl, serverMessageSchema } from "../src/index.js";

describe("room links and messages", () => {
  it("puts the room token in the fragment", () => {
    const url = roomUrl("https://trazo.example", "r1", "k/1");
    expect(url).toBe("https://trazo.example/r/r1#k=k%2F1");
    expect(roomTokenFromFragment(new URL(url).hash)).toBe("k/1");
    expect(roomTokenFromFragment("#t=other")).toBeNull();
  });

  it("validates client messages", () => {
    const color = { background: "#a5d8ff", stroke: "#1971c2" };
    expect(clientMessageSchema.safeParse({ type: "join", roomId: "r", token: "t", name: "  Nutria  ", color }).data).toMatchObject({
      name: "Nutria",
    });
    expect(clientMessageSchema.safeParse({ type: "join", roomId: "r", token: "t", name: "   ", color }).success).toBe(false);
    expect(clientMessageSchema.safeParse({ type: "pointer", pointer: { x: 1, y: Infinity, tool: "pointer" }, button: "up" }).success).toBe(false);
    expect(clientMessageSchema.safeParse({ type: "elements", elements: [{ id: "a" }] }).success).toBe(false);
    expect(clientMessageSchema.safeParse({ type: "nope" }).success).toBe(false);
  });

  it("validates server messages", () => {
    expect(serverMessageSchema.safeParse({ type: "poke", rev: 3 }).success).toBe(true);
    expect(serverMessageSchema.safeParse({ type: "closed", reason: "revoked" }).success).toBe(true);
  });
});
