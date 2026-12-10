import { describe, expect, it } from "vitest";

import { readAuthReturn } from "@/features/account/auth-return";

describe("readAuthReturn", () => {
  it("ignores normal URLs", () => {
    expect(readAuthReturn(new URL("https://trazo.seiyadev.com/?view=recent"))).toBeNull();
  });

  it("reports a GitHub account outside the allowlist", () => {
    expect(readAuthReturn(new URL("https://trazo.seiyadev.com/?auth=failed&error=NOT_ALLOWED"))).toEqual({
      error: "auth/not-allowed",
      cleanUrl: "/",
    });
  });

  it("reports other failures generically and keeps unrelated params", () => {
    expect(readAuthReturn(new URL("https://trazo.seiyadev.com/?view=recent&auth=failed&error=state_mismatch#x"))).toEqual({
      error: "auth/failed",
      cleanUrl: "/?view=recent#x",
    });
  });
});
