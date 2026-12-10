import { accountSchema } from "@trazo/shared";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestApp, signInAsTestUser, TEST_ORIGIN, type TestApp } from "./helpers.js";

describe("auth", () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp({
      E2E_TEST_AUTH: "1",
      GITHUB_CLIENT_ID: "test-client-id",
      GITHUB_CLIENT_SECRET: "test-client-secret",
      ALLOWED_GITHUB_IDS: "107567624",
    });
  });

  afterAll(() => testApp.close());

  const server = () => testApp.app.getHttpServer();

  it("answers /api/me with 401 without a session", async () => {
    const response = await request(server()).get("/api/me").expect(401);
    expect(response.body).toEqual({ code: "unauthorized" });
  });

  it("answers /api/me with the account once signed in", async () => {
    const cookie = await signInAsTestUser(testApp.app, "ana");
    const response = await request(server()).get("/api/me").set("Cookie", cookie).expect(200);
    expect(accountSchema.parse(response.body)).toMatchObject({ name: "ana", image: null });
  });

  it("signs the same key in as the same user", async () => {
    const first = await signInAsTestUser(testApp.app, "same");
    const second = await signInAsTestUser(testApp.app, "same");
    const idOf = async (cookie: string) =>
      (await request(server()).get("/api/me").set("Cookie", cookie).expect(200)).body.id;
    expect(await idOf(first)).toBe(await idOf(second));
  });

  it("issues an httpOnly, SameSite=Lax session cookie without Secure over http", async () => {
    const response = await request(server())
      .post("/api/auth/test/sign-in")
      .set("Origin", TEST_ORIGIN)
      .send({ key: "cookie" })
      .expect(200);
    const session = (response.headers["set-cookie"] as unknown as string[]).find((c) => c.includes("session_token"));
    expect(session).toMatch(/HttpOnly/i);
    expect(session).toMatch(/SameSite=Lax/i);
    expect(session).not.toMatch(/Secure/i);
  });

  it("ends the session on sign-out", async () => {
    const cookie = await signInAsTestUser(testApp.app, "leaving");
    await request(server()).post("/api/auth/sign-out").set("Origin", TEST_ORIGIN).set("Cookie", cookie).expect(200);
    await request(server()).get("/api/me").set("Cookie", cookie).expect(401);
  });

  it("sends GitHub sign-in to GitHub with the callback on the app origin", async () => {
    const response = await request(server())
      .post("/api/auth/sign-in/social")
      .set("Origin", TEST_ORIGIN)
      .send({ provider: "github", callbackURL: "/" })
      .expect(200);
    const url = new URL(response.body.url as string);
    expect(url.origin).toBe("https://github.com");
    expect(url.searchParams.get("redirect_uri")).toBe(`${TEST_ORIGIN}/api/auth/callback/github`);
  });

  it("offers passkey registration bound to the app host", async () => {
    const cookie = await signInAsTestUser(testApp.app, "passkey");
    const response = await request(server())
      .get("/api/auth/passkey/generate-register-options")
      .set("Cookie", cookie)
      .expect(200);
    expect(response.body.rp).toMatchObject({ id: "localhost", name: "trazo" });
  });

  it("refuses passkey registration without a session", async () => {
    await request(server()).get("/api/auth/passkey/generate-register-options").expect(401);
  });
});

describe("auth without the e2e flag", () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  afterAll(() => testApp.close());

  it("has no test sign-in endpoint", async () => {
    await request(testApp.app.getHttpServer())
      .post("/api/auth/test/sign-in")
      .set("Origin", TEST_ORIGIN)
      .send({ key: "intruder" })
      .expect(404);
  });
});
