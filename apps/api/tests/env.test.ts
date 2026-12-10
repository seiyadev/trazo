import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/config/env.js";

describe("parseEnv", () => {
  it("applies defaults", () => {
    const env = parseEnv({ APP_ORIGIN: "https://trazo.seiyadev.com" });
    expect(env).toMatchObject({ NODE_ENV: "development", PORT: 3000, LOG_LEVEL: "info" });
  });

  it("coerces the port to a number", () => {
    expect(parseEnv({ APP_ORIGIN: "http://localhost:8080", PORT: "4000" }).PORT).toBe(4000);
  });

  it("requires APP_ORIGIN", () => {
    expect(() => parseEnv({})).toThrow(/APP_ORIGIN/);
  });

  it.each(["https://trazo.seiyadev.com/", "https://trazo.seiyadev.com/app", "trazo.seiyadev.com"])(
    "rejects %s as an origin",
    (origin) => {
      expect(() => parseEnv({ APP_ORIGIN: origin })).toThrow(/APP_ORIGIN/);
    },
  );
});
