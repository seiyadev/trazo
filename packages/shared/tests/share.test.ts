import { describe, expect, it } from "vitest";
import { shareUrl, tokenFromFragment } from "../src/index.js";

describe("share links", () => {
  it("puts the token in the fragment and reads it back", () => {
    const url = shareUrl("https://trazo.example", "abc", "to/ken+=");
    expect(url).toBe("https://trazo.example/s/abc#t=to%2Fken%2B%3D");
    expect(tokenFromFragment(new URL(url).hash)).toBe("to/ken+=");
  });

  it("returns null without a token", () => {
    expect(tokenFromFragment("")).toBeNull();
    expect(tokenFromFragment("#t=")).toBeNull();
    expect(tokenFromFragment("#x=1")).toBeNull();
    expect(tokenFromFragment("#t=%E0%A4%A")).toBeNull();
    expect(tokenFromFragment("#x=1&t=abc")).toBe("abc");
  });
});
