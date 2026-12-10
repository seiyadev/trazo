import { parseEnv, type Env } from "../src/config/env.js";

export function testEnv(overrides: Record<string, string> = {}): Env {
  return parseEnv({
    NODE_ENV: "test",
    APP_ORIGIN: "http://localhost:8080",
    LOG_LEVEL: "silent",
    ...overrides,
  });
}
