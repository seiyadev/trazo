import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;
/** API de pruebas: PGlite en memoria y el inicio de sesión del e2e (nunca en producción). */
export const E2E_API_PORT = 4174;
const ORIGIN = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: ORIGIN,
    locale: "es-ES",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    // Touch + WebKit: lo más cercano a iPad Safari en pruebas automatizadas.
    { name: "ipad", use: { ...devices["iPad Pro 11 landscape"] } },
  ],
  webServer: [
    {
      // La API compilada, como en producción, pero con PGlite y el inicio de sesión de prueba.
      command: "pnpm --filter @trazo/shared build && pnpm --filter @trazo/api build && node ../api/dist/main.js",
      url: `http://localhost:${E2E_API_PORT}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        NODE_ENV: "test",
        PORT: String(E2E_API_PORT),
        APP_ORIGIN: ORIGIN,
        DATABASE_URL: "pglite:memory",
        BETTER_AUTH_SECRET: "e2e-only-secret-e2e-only-secret-0123456789",
        GITHUB_CLIENT_ID: "e2e-client-id",
        GITHUB_CLIENT_SECRET: "e2e-client-secret",
        ALLOWED_GITHUB_IDS: "1",
        E2E_TEST_AUTH: "1",
        // Imágenes en memoria, servidas por la misma API con URLs firmadas.
        S3_ENDPOINT: "memory",
        LOG_LEVEL: "warn",
        RATE_LIMIT_PER_MINUTE: "100000",
      },
    },
    {
      // Las pruebas corren contra el build de producción (igual que Caddy, incl. el service worker).
      command: `pnpm build && pnpm preview --port ${PORT} --strictPort`,
      url: ORIGIN,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: { TRAZO_API_URL: `http://localhost:${E2E_API_PORT}` },
    },
  ],
});
