import { expect, test, type Page } from "@playwright/test";

import { signInForTest } from "./auth.ts";
import { card, pullNow, SYNC_TIMEOUT, waitForPushed } from "./helpers.ts";

const IMAGE_FIXTURE = new URL("./fixtures/photo.excalidraw", import.meta.url).pathname;
const IMAGES_FAILED = "Tus tableros se sincronizaron, pero algunas imágenes no se pudieron subir. Se volverá a intentar.";

const isStorageUpload = (url: URL) => url.pathname === "/api/storage-memory";
const isSyncApi = (url: URL) => url.pathname.startsWith("/api/sync/");

const syncStatus = (page: Page) => page.getByTestId("account-row").getByTestId("sync-status");

async function signedIn(page: Page) {
  await page.goto("/");
  await signInForTest(page);
  await page.reload();
  await expect(syncStatus(page)).toHaveText("Sincronizado", { timeout: SYNC_TIMEOUT });
}

async function syncDetail(page: Page) {
  await page.getByTestId("account-row").click();
  return page.getByRole("dialog", { name: "Ajustes" }).getByTestId("sync-detail");
}

test.describe("sync status", () => {
  // page.route no ve las peticiones que pasan por el service worker.
  test.use({ serviceWorkers: "block" });

  test("a server that does not answer is not reported as offline", async ({ page }) => {
    await signedIn(page);
    await page.route(isSyncApi, (route) => route.abort());
    await pullNow(page);
    await expect(syncStatus(page)).toHaveText("Servidor no disponible", { timeout: SYNC_TIMEOUT });
    await expect(await syncDetail(page)).toContainText("No se pudo contactar al servidor");

    await page.unroute(isSyncApi);
    await pullNow(page);
    await expect(syncStatus(page)).toHaveText("Sincronizado", { timeout: SYNC_TIMEOUT });
  });

  test("a rejected image upload says only images failed, and the next pass recovers", async ({ page }) => {
    await signedIn(page);
    // Así llega un rechazo de R2 sin cabeceras CORS: fetch falla aunque haya red.
    await page.route(isStorageUpload, (route) => (route.request().method() === "PUT" ? route.abort() : route.fallback()));
    await page.getByTestId("import-input").setInputFiles(IMAGE_FIXTURE);
    await expect(card(page, "photo")).toBeVisible();

    await expect(page.getByText(IMAGES_FAILED, { exact: true })).toBeVisible({ timeout: SYNC_TIMEOUT });
    await expect(syncStatus(page)).toHaveText("Error al sincronizar");
    await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible();

    // El reintento automático del runner puede adelantarse a un clic en el toast: se pide la pasada.
    await page.unroute(isStorageUpload);
    await pullNow(page);
    await expect(syncStatus(page)).toHaveText("Sincronizado", { timeout: SYNC_TIMEOUT });
    await waitForPushed(page);
  });
});
