import { describe, expect, it } from "vitest";
import { isServerPath } from "@/lib/server-paths";

describe("isServerPath", () => {
  it.each([
    "/api",
    "/api/health",
    "/api/auth/callback/github?code=abc&state=xyz",
    "/api?x=1",
    "/ws",
    "/ws?room=1",
    "/ws/rooms/abc",
  ])("treats %s as a server path", (path) => {
    expect(isServerPath(path)).toBe(true);
  });

  it.each(["/", "/b/abc123", "/apiary", "/wsx", "/assets/api.js", "/?view=trash"])(
    "leaves %s to the app",
    (path) => {
      expect(isServerPath(path)).toBe(false);
    },
  );
});
