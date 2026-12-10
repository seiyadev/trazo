import { describe, expect, it } from "vitest";
import { healthResponseSchema } from "../src/index.js";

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
