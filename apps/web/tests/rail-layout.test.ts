import { describe, expect, it } from "vitest";

import {
  avatarSlots,
  RAIL_BREAKPOINTS,
  RAIL_LABELS_IN_ROOM_MIN_WIDTH,
  RAIL_LABELS_MIN_WIDTH,
  RAIL_TOOLBAR_MIN_WIDTH,
  railLayout,
  railTitleWidth,
} from "@/features/editor/rail-layout";

describe("rail layout", () => {
  it("drops the bar to its own row when it does not fit next to the tools", () => {
    for (const width of [320, 390, 834, 1024, RAIL_TOOLBAR_MIN_WIDTH - 1]) {
      expect(railLayout(width, false)).toEqual({ placement: "row", labels: false });
      expect(railLayout(width, true)).toEqual({ placement: "row", labels: false });
    }
  });

  it("keeps the bar next to the tools from iPad landscape up, with text when there is room", () => {
    expect(railLayout(RAIL_TOOLBAR_MIN_WIDTH, false)).toEqual({ placement: "toolbar", labels: false });
    expect(railLayout(1194, false)).toEqual({ placement: "toolbar", labels: false });
    expect(railLayout(RAIL_LABELS_MIN_WIDTH, false)).toEqual({ placement: "toolbar", labels: true });
  });

  it("needs more width for text in a room, where the avatars take space", () => {
    expect(railLayout(RAIL_LABELS_MIN_WIDTH, true)).toEqual({ placement: "toolbar", labels: false });
    expect(railLayout(RAIL_LABELS_IN_ROOM_MIN_WIDTH - 1, true).labels).toBe(false);
    expect(railLayout(RAIL_LABELS_IN_ROOM_MIN_WIDTH, true)).toEqual({ placement: "toolbar", labels: true });
  });

  it("listens to every width where the layout changes, in order", () => {
    expect([...RAIL_BREAKPOINTS]).toEqual([...RAIL_BREAKPOINTS].sort((a, b) => a - b));
    for (const width of RAIL_BREAKPOINTS) {
      const changesAt = (inRoom: boolean) =>
        JSON.stringify(railLayout(width - 1, inRoom)) !== JSON.stringify(railLayout(width, inRoom));
      expect(changesAt(true) || changesAt(false)).toBe(true);
    }
  });

  it("shows fewer avatars and a shorter title when space is short", () => {
    expect(avatarSlots({ placement: "toolbar", labels: true })).toBe(4);
    expect(avatarSlots({ placement: "toolbar", labels: false })).toBe(3);
    expect(avatarSlots({ placement: "row", labels: false })).toBe(3);
    expect(railTitleWidth({ placement: "row", labels: false })).toContain("shrink");
    expect(railTitleWidth({ placement: "toolbar", labels: false })).toContain("shrink-0");
  });
});
