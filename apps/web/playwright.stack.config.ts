import { defineConfig, devices } from "@playwright/test";

/** El stack de Docker ya corriendo (`pnpm stack:up`): estas pruebas no levantan servidor. */
const STACK_URL = process.env.TRAZO_STACK_URL ?? "http://localhost:8080";

export default defineConfig({
  testDir: "e2e-stack",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: STACK_URL,
    locale: "es-ES",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
