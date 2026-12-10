import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/config/env.js";

const BASE = {
  APP_ORIGIN: "https://trazo.seiyadev.com",
  DATABASE_URL: "postgres://trazo:secret@postgres:5432/trazo",
  BETTER_AUTH_SECRET: "x".repeat(32),
};

const PRODUCTION = {
  ...BASE,
  NODE_ENV: "production",
  GITHUB_CLIENT_ID: "client-id",
  GITHUB_CLIENT_SECRET: "client-secret",
  ALLOWED_GITHUB_IDS: "107567624",
  S3_ENDPOINT: "https://account.r2.cloudflarestorage.com",
  S3_PUBLIC_ENDPOINT: "https://account.r2.cloudflarestorage.com",
  S3_ACCESS_KEY_ID: "key",
  S3_SECRET_ACCESS_KEY: "secret",
};

describe("parseEnv", () => {
  it("applies defaults", () => {
    expect(parseEnv(BASE)).toMatchObject({
      NODE_ENV: "development",
      PORT: 3000,
      LOG_LEVEL: "info",
      ALLOWED_GITHUB_IDS: [],
      E2E_TEST_AUTH: false,
    });
  });

  it("coerces the port to a number", () => {
    expect(parseEnv({ ...BASE, PORT: "4000" }).PORT).toBe(4000);
  });

  it.each(["APP_ORIGIN", "DATABASE_URL", "BETTER_AUTH_SECRET"])("requires %s", (key) => {
    const source: Record<string, string> = { ...BASE };
    delete source[key];
    expect(() => parseEnv(source)).toThrow(new RegExp(key));
  });

  it.each(["https://trazo.seiyadev.com/", "https://trazo.seiyadev.com/app", "trazo.seiyadev.com"])(
    "rejects %s as an origin",
    (origin) => {
      expect(() => parseEnv({ ...BASE, APP_ORIGIN: origin })).toThrow(/APP_ORIGIN/);
    },
  );

  it("rejects a short auth secret", () => {
    expect(() => parseEnv({ ...BASE, BETTER_AUTH_SECRET: "short" })).toThrow(/BETTER_AUTH_SECRET/);
  });

  it("rejects database URLs that are neither postgres nor pglite", () => {
    expect(() => parseEnv({ ...BASE, DATABASE_URL: "mysql://x" })).toThrow(/DATABASE_URL/);
  });

  it("splits the GitHub allowlist into numeric ids", () => {
    expect(parseEnv({ ...BASE, ALLOWED_GITHUB_IDS: " 1, 22 ,," }).ALLOWED_GITHUB_IDS).toEqual(["1", "22"]);
  });

  it("rejects non-numeric GitHub ids", () => {
    expect(() => parseEnv({ ...BASE, ALLOWED_GITHUB_IDS: "seiyadev" })).toThrow(/ALLOWED_GITHUB_IDS/);
  });

  it("accepts a complete production configuration", () => {
    expect(parseEnv(PRODUCTION).NODE_ENV).toBe("production");
  });

  it.each(["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "ALLOWED_GITHUB_IDS"])(
    "requires %s in production",
    (key) => {
      expect(() => parseEnv({ ...PRODUCTION, [key]: "" })).toThrow(new RegExp(key));
    },
  );

  it.each(["S3_ENDPOINT", "S3_PUBLIC_ENDPOINT", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"])(
    "requires %s in production",
    (key) => {
      expect(() => parseEnv({ ...PRODUCTION, [key]: "" })).toThrow(new RegExp(key));
    },
  );

  it("refuses in-memory storage in production", () => {
    expect(() => parseEnv({ ...PRODUCTION, S3_ENDPOINT: "memory" })).toThrow(/S3_ENDPOINT/);
  });

  it("refuses the e2e sign-in in production", () => {
    expect(() => parseEnv({ ...PRODUCTION, E2E_TEST_AUTH: "1" })).toThrow(/E2E_TEST_AUTH/);
  });

  it("refuses PGlite in production", () => {
    expect(() => parseEnv({ ...PRODUCTION, DATABASE_URL: "pglite:memory" })).toThrow(/DATABASE_URL/);
  });
});
