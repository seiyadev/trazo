import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { JSON_BODY_LIMIT_BYTES } from "../src/app.js";
import { createTestApp, TEST_ORIGIN, type TestApp } from "./helpers.js";

describe("HTTP hardening", () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  afterAll(() => testApp.close());

  const server = () => testApp.app.getHttpServer();

  it("refuses state-changing requests without the app origin", async () => {
    const response = await request(server()).post("/api/nope").send({}).expect(403);
    expect(response.body).toEqual({ code: "forbidden" });
  });

  it("refuses state-changing requests from another origin", async () => {
    await request(server()).post("/api/nope").set("Origin", "https://evil.example").send({}).expect(403);
  });

  it("lets same-origin requests through to routing", async () => {
    await request(server()).post("/api/nope").set("Origin", TEST_ORIGIN).send({}).expect(404);
  });

  it("does not ask for an origin on reads", async () => {
    await request(server()).get("/api/health").expect(200);
  });

  it("answers bodies over the limit with a JSON 413", async () => {
    const response = await request(server())
      .post("/api/nope")
      .set("Origin", TEST_ORIGIN)
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ blob: "x".repeat(JSON_BODY_LIMIT_BYTES) }))
      .expect(413);
    expect(response.body).toEqual({ code: "payload_too_large" });
  });

  it("answers malformed JSON with a JSON 400", async () => {
    const response = await request(server())
      .post("/api/nope")
      .set("Origin", TEST_ORIGIN)
      .set("Content-Type", "application/json")
      .send("{nope")
      .expect(400);
    expect(response.body).toEqual({ code: "invalid_request" });
  });
});

describe("rate limit", () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp({ RATE_LIMIT_PER_MINUTE: "2" });
  });

  afterAll(() => testApp.close());

  it("answers with a JSON 429 past the per-minute limit", async () => {
    const server = testApp.app.getHttpServer();
    await request(server).get("/api/health").expect(200);
    await request(server).get("/api/health").expect(200);
    const response = await request(server).get("/api/health").expect(429);
    expect(response.body).toEqual({ code: "rate_limited" });
  });
});
