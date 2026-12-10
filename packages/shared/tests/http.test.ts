import { describe, expect, it } from "vitest";
import { accountSchema, API_ERROR_CODES, apiErrorSchema, healthResponseSchema } from "../src/index.js";

describe("healthResponseSchema", () => {
  it("accepts the API response", () => {
    expect(healthResponseSchema.parse({ status: "ok", version: "0.2.0" })).toEqual({
      status: "ok",
      version: "0.2.0",
    });
  });

  it("rejects another status or an empty version", () => {
    expect(healthResponseSchema.safeParse({ status: "down", version: "0.2.0" }).success).toBe(false);
    expect(healthResponseSchema.safeParse({ status: "ok", version: "" }).success).toBe(false);
  });
});

describe("apiErrorSchema", () => {
  it.each(API_ERROR_CODES)("accepts %s", (code) => {
    expect(apiErrorSchema.parse({ code })).toEqual({ code });
  });

  it("rejects unknown codes and error messages", () => {
    expect(apiErrorSchema.safeParse({ code: "boom" }).success).toBe(false);
    expect(apiErrorSchema.safeParse({ message: "stack trace" }).success).toBe(false);
  });
});

describe("accountSchema", () => {
  it("accepts an account without an avatar", () => {
    expect(accountSchema.parse({ id: "u1", name: "Ana", image: null })).toEqual({ id: "u1", name: "Ana", image: null });
  });

  it("requires an id", () => {
    expect(accountSchema.safeParse({ id: "", name: "Ana", image: null }).success).toBe(false);
  });
});
