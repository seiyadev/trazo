import type { INestApplication } from "@nestjs/common";
import { healthResponseSchema } from "@trazo/shared";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { readAppVersion } from "../src/version.js";
import { testEnv } from "./helpers.js";

describe("GET /api/health", () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createApp(testEnv());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("answers ok with the API version", async () => {
    const response = await request(app.getHttpServer()).get("/api/health").expect(200);
    expect(healthResponseSchema.parse(response.body)).toEqual({
      status: "ok",
      version: readAppVersion(),
    });
  });

  it("answers unknown routes with a JSON 404", async () => {
    const response = await request(app.getHttpServer()).get("/api/nope").expect(404);
    expect(response.headers["content-type"]).toMatch(/application\/json/);
  });

  it("serves only under the /api prefix", async () => {
    await request(app.getHttpServer()).get("/health").expect(404);
  });
});
