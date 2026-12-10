import type { NestExpressApplication } from "@nestjs/platform-express";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createStorages } from "../src/storage/create-storages.js";
import { createAuth } from "../src/auth/auth.js";
import { parseEnv, type Env } from "../src/config/env.js";
import { openDatabase, type DatabaseHandle } from "../src/db/database.js";

export const TEST_ORIGIN = "http://localhost:8080";

export function testEnv(overrides: Record<string, string> = {}): Env {
  return parseEnv({
    NODE_ENV: "test",
    APP_ORIGIN: TEST_ORIGIN,
    LOG_LEVEL: "silent",
    DATABASE_URL: "pglite:memory",
    BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-0123",
    ...overrides,
  });
}

export interface TestApp {
  app: NestExpressApplication;
  database: DatabaseHandle;
  env: Env;
  close(): Promise<void>;
}

/** API completa sobre PGlite en memoria, con migraciones aplicadas como en producción. */
export async function createTestApp(overrides: Record<string, string> = {}): Promise<TestApp> {
  const env = testEnv(overrides);
  const database = await openDatabase(env.DATABASE_URL);
  await database.migrate();
  const app = await createApp({ env, database, auth: createAuth(env, database.db), storages: createStorages(env) });
  await app.init();
  return { app, database, env, close: () => app.close() };
}

/** Inicia sesión con el plugin del e2e y devuelve la cookie lista para mandarla. */
export async function signInAsTestUser(
  app: NestExpressApplication,
  key: string,
  headers: Record<string, string> = {},
): Promise<string> {
  const response = await request(app.getHttpServer())
    .post("/api/auth/test/sign-in")
    .set("Origin", TEST_ORIGIN)
    .set(headers)
    .send({ key })
    .expect(200);
  return cookieHeader(response);
}

/** Las cookies que puso una respuesta, como las mandaría el navegador en la siguiente petición. */
export function cookieHeader(response: request.Response): string {
  const setCookie = response.headers["set-cookie"] as unknown as string[];
  return setCookie.map((cookie) => cookie.split(";")[0]).join("; ");
}
