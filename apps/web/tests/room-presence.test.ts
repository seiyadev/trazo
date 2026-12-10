import type { Peer } from "@trazo/shared";
import { describe, expect, it } from "vitest";

import { Collaborators } from "@/lib/room/collaborators";
import { cursorColorId, excalidrawHash, excalidrawHueStep, hueOf } from "@/lib/room/cursor-color";
import { COLLABORATOR_COLORS, OWNER_COLOR } from "@/lib/room/identity";
import { avatarColors, avatarStack, initials, memberOf, type RoomMember, sameMembers } from "@/lib/room/members";

function peer(id: string, overrides: Partial<Peer> = {}): Peer {
  return {
    id,
    name: id,
    color: { background: "#a5d8ff", stroke: "#1971c2" },
    isOwner: false,
    state: "active",
    selectedElementIds: [],
    ...overrides,
  };
}

describe("room members", () => {
  it("keeps who someone is, not what they select", () => {
    const member = memberOf(peer("a", { name: "Nutria azul", isOwner: true, state: "idle", selectedElementIds: ["x"] }));
    expect(member).toEqual({
      id: "a",
      name: "Nutria azul",
      color: { background: "#a5d8ff", stroke: "#1971c2" },
      isOwner: true,
      state: "idle",
    });
  });

  it("compares people and presence, so a new selection does not repaint the bar", () => {
    const before = [memberOf(peer("a")), memberOf(peer("b"))];
    expect(sameMembers(before, [memberOf(peer("a", { selectedElementIds: ["x"] })), memberOf(peer("b"))])).toBe(true);
    expect(sameMembers(before, [memberOf(peer("a", { state: "away" })), memberOf(peer("b"))])).toBe(false);
    expect(sameMembers(before, [memberOf(peer("a"))])).toBe(false);
    expect(sameMembers(before, [memberOf(peer("b")), memberOf(peer("a"))])).toBe(false);
    expect(sameMembers(before, [memberOf(peer("a", { name: "Otra" })), memberOf(peer("b"))])).toBe(false);
  });

  it("takes initials from up to two words, by grapheme", () => {
    expect(initials("Nutria azul")).toBe("NA");
    expect(initials("  axel   chávez  herrera ")).toBe("AC");
    expect(initials("Ñandú")).toBe("Ñ");
    expect(initials("🦊 zorro")).toBe("🦊Z");
    expect(initials("👩‍💻 Dev")).toBe("👩‍💻D");
    expect(initials("   ")).toBe("?");
  });

  it("stacks what fits and turns the last slot into +N", () => {
    const people = ["a", "b", "c", "d", "e"];
    expect(avatarStack(people, 5)).toEqual({ shown: people, hidden: 0 });
    expect(avatarStack(people, 4)).toEqual({ shown: ["a", "b", "c"], hidden: 2 });
    expect(avatarStack(people, 3)).toEqual({ shown: ["a", "b"], hidden: 3 });
    expect(avatarStack(["a", "b"], 3)).toEqual({ shown: ["a", "b"], hidden: 0 });
    expect(avatarStack(people, 1)).toEqual({ shown: [], hidden: 5 });
  });

  it("paints the avatar in the person's color with readable text", () => {
    expect(avatarColors({ background: "#A5D8FF", stroke: "#1971c2" })).toEqual({ background: "#a5d8ff", text: "#000000" });
    expect(avatarColors({ background: "#1e1e1e", stroke: "#000" })).toEqual({ background: "#1e1e1e", text: "#ffffff" });
    expect(avatarColors({ background: "transparent", stroke: "#000" })).toBeNull();
  });
});

describe("cursor color", () => {
  it("hashes exactly like Excalidraw 0.18.1, overflow and non-ASCII included", () => {
    // Valores de hashToInteger de @excalidraw/excalidraw 0.18.1.
    expect(excalidrawHash("abc")).toBe(96354);
    expect(excalidrawHash("Xk3_pQ9zR2mWvB7nL0aYcD")).toBe(3192454635);
    expect(excalidrawHash("sala-ñandú-🦊")).toBe(4689079631);
    expect(excalidrawHueStep("sala-ñandú-🦊")).toBe(34);
  });

  it("reads the hue of a color", () => {
    expect(hueOf("#ff0000")).toBe(0);
    expect(hueOf("#00ff00")).toBe(120);
    expect(hueOf("#0000ff")).toBe(240);
    expect(Math.round(hueOf("#a5d8ff")!)).toBe(206);
    expect(Math.round(hueOf("#fcc2d7")!)).toBe(338);
    expect(hueOf("#808080")).toBeNull();
  });

  it("gives each person an id that Excalidraw paints in their color", () => {
    for (const color of [...COLLABORATOR_COLORS, OWNER_COLOR]) {
      const id = cursorColorId("socket-1", color.background);
      expect(id.startsWith("socket-1:")).toBe(true);
      expect(excalidrawHueStep(id) * 10).toBeCloseTo(hueOf(color.background)!, -1);
    }
    expect(cursorColorId("socket-1", "#a5d8ff")).toBe(cursorColorId("socket-1", "#A5D8FF"));
    expect(cursorColorId("socket-1", "#a5d8ff")).not.toBe(cursorColorId("socket-2", "#a5d8ff"));
  });

  it("leaves the id alone for colors without a hue", () => {
    expect(cursorColorId("socket-1", "#808080")).toBe("socket-1");
    expect(cursorColorId("socket-1", "rojo")).toBe("socket-1");
  });

  it("hands Excalidraw the color id and keeps the socket as the key", () => {
    const collaborators = new Collaborators();
    collaborators.setPeers([peer("me"), peer("a", { color: { background: "#fcc2d7", stroke: "#c2255c" } })], "me");
    const collaborator = collaborators.toMap().get("a" as never)!;
    expect(collaborator.socketId).toBe("a");
    expect(collaborator.id).toBe(cursorColorId("a", "#fcc2d7"));
    expect(excalidrawHueStep(collaborator.id!)).toBe(34);
    expect(collaborators.members().map((member: RoomMember) => member.id)).toEqual(["a"]);
  });
});
