import { describe, expect, it } from "vitest";

import { reconcilePenFlags } from "@/lib/pen/pen-flags";

const flags = (penMode: boolean, penDetected: boolean) => ({ penMode, penDetected });

describe("reconcilePenFlags", () => {
  it("does nothing when Excalidraw matches what is saved", () => {
    expect(reconcilePenFlags(flags(true, true), flags(true, true))).toEqual({ persist: null, restoreDetected: false });
    expect(reconcilePenFlags(flags(false, false), flags(false, false))).toEqual({
      persist: null,
      restoreDetected: false,
    });
  });

  it("restores penDetected dropped by restore() without persisting a change", () => {
    expect(reconcilePenFlags(flags(false, true), flags(false, false))).toEqual({
      persist: null,
      restoreDetected: true,
    });
  });

  it("persists a pen detected for the first time", () => {
    expect(reconcilePenFlags(flags(false, false), flags(true, true))).toEqual({
      persist: flags(true, true),
      restoreDetected: false,
    });
  });

  it("persists pen mode turned off and keeps penDetected", () => {
    expect(reconcilePenFlags(flags(true, true), flags(false, true))).toEqual({
      persist: flags(false, true),
      restoreDetected: false,
    });
  });

  it("persists pen mode turned on from the menu", () => {
    expect(reconcilePenFlags(flags(false, true), flags(true, true))).toEqual({
      persist: flags(true, true),
      restoreDetected: false,
    });
  });
});
