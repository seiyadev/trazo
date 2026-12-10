import { healthResponseSchema } from "@trazo/shared";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readAppVersion } from "../src/version.js";
import { createTestApp, type TestApp } from "./helpers.js";

describe("GET /api/health", () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  afterAll(() => testApp.close());

  it("answers ok with the API version", async () => {
    const response = await request(testApp.app.getHttpServer()).get("/api/health").expect(200);
    expect(healthResponseSchema.parse(response.body)).toEqual({
      status: "ok",
      version: readAppVersion(),
    });
  });

  it("answers unknown routes with a JSON 404", async () => {
    const response = await request(testApp.app.getHttpServer()).get("/api/nope").expect(404);
    expect(response.body).toEqual({ code: "not_found" });
  });

  it("serves only under the /api prefix", async () => {
    await request(testApp.app.getHttpServer()).get("/health").expect(404);
  });
});
