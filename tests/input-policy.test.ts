import { describe, expect, it } from "vitest";

import { allStylus, contextMenuVerdict, touchEndVerdict, touchStartVerdict } from "@/lib/pen/input-policy";

const stylus = { touchType: "stylus" };
const direct = { touchType: "direct" };
const untyped = {};

const noPointers = { fingers: 0, pens: 0 };
const penOnly = { fingers: 0, pens: 1 };
const fingerOnly = { fingers: 1, pens: 0 };

describe("input-policy", () => {
  it("typed touches: only all-stylus counts as the pen", () => {
    expect(allStylus([stylus], noPointers)).toBe(true);
    expect(allStylus([stylus, stylus], noPointers)).toBe(true);
    expect(allStylus([stylus, direct], penOnly)).toBe(false);
    expect(allStylus([direct], penOnly)).toBe(false);
  });

  it("untyped touches fall back to the pointer counts", () => {
    expect(allStylus([untyped], penOnly)).toBe(true);
    expect(allStylus([untyped], { fingers: 1, pens: 1 })).toBe(false);
    expect(allStylus([untyped], fingerOnly)).toBe(false);
    expect(allStylus([untyped], noPointers)).toBe(false);
  });

  it("touchstart passes only for the pen", () => {
    expect(touchStartVerdict([stylus], noPointers)).toBe("pass");
    expect(touchStartVerdict([direct], noPointers)).toBe("swallow");
    expect(touchStartVerdict([untyped], penOnly)).toBe("pass");
    expect(touchStartVerdict([untyped], fingerOnly)).toBe("swallow");
  });

  it("touchend passes only when the pen ends and no finger remains", () => {
    expect(touchEndVerdict([stylus], [], noPointers, "pen")).toBe("pass");
    expect(touchEndVerdict([stylus], [direct], fingerOnly, "pen")).toBe("swallow");
    expect(touchEndVerdict([direct], [], noPointers, "finger")).toBe("swallow");

    expect(touchEndVerdict([untyped], [], noPointers, "pen")).toBe("pass");
    expect(touchEndVerdict([untyped], [untyped], fingerOnly, "pen")).toBe("swallow");
    expect(touchEndVerdict([untyped], [], noPointers, "finger")).toBe("swallow");
    expect(touchEndVerdict([untyped], [], noPointers, null)).toBe("swallow");
  });

  it("context menu: fingers are swallowed, pen and mouse pass", () => {
    expect(contextMenuVerdict("touch", penOnly)).toBe("swallow");
    expect(contextMenuVerdict("pen", fingerOnly)).toBe("pass");
    expect(contextMenuVerdict("mouse", fingerOnly)).toBe("pass");
    expect(contextMenuVerdict(undefined, fingerOnly)).toBe("swallow");
    expect(contextMenuVerdict(undefined, { fingers: 1, pens: 1 })).toBe("pass");
    expect(contextMenuVerdict(undefined, noPointers)).toBe("pass");
  });
});
