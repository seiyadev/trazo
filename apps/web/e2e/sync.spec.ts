import { expect, test, type Browser, type Page } from "@playwright/test";

import { newTestUserKey, signInForTest } from "./auth.ts";
import {
  backToDashboard,
  card,
  createBoardFromDashboard,
  drawRectangle,
  pullNow,
  readScene,
  SYNC_TIMEOUT,
  waitForEditor,
  waitForPushed,
  waitForSaved,
} from "./helpers.ts";

const IMAGE_FIXTURE = new URL("./fixtures/photo.excalidraw", import.meta.url).pathname;
const SLOW_PULL_MS = 1500;

/** Dos "dispositivos": contextos separados (cada uno con su IndexedDB) con la misma cuenta. */
async function twoDevices(browser: Browser): Promise<[Page, Page]> {
  const key = newTestUserKey();
  const pages: Page[] = [];
  for (let i = 0; i < 2; i += 1) {
    const page = await (await browser.newContext()).newPage();
    await page.goto("/");
    await signInForTest(page, "Ana", key);
    await page.reload();
    await expect(page.getByTestId("account-row").getByTestId("sync-status")).toHaveText("Sincronizado", {
      timeout: SYNC_TIMEOUT,
    });
    pages.push(page);
  }
  return pages as [Page, Page];
}

/** Simula que la pestaña pasa a segundo plano (cambiar de app en el iPad, cerrar la tapa). */
async function hidePage(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

test.describe("device sync", () => {
  // Dos contextos con editor: más lento que el resto.
  test.slow();

  test("boards, edits and deletions reach the other device, also with the board open", async ({ browser }) => {
    const [a, b] = await twoDevices(browser);

    const boardId = await createBoardFromDashboard(a);
    await drawRectangle(a);
    await waitForSaved(a, boardId, 1);
    await waitForPushed(a);

    await pullNow(b);
    await expect(b.getByTestId("board-card")).toHaveCount(1, { timeout: SYNC_TIMEOUT });
    await b.goto(`/b/${boardId}`);
    await waitForEditor(b);
    expect((await readScene(b, boardId))?.elements).toBe(1);

    // Con el tablero abierto en los dos: B dibuja, A lo recibe en su editor y lo conserva al guardar.
    await drawRectangle(b, { x: 700, y: 420 }, 120);
    await waitForSaved(b, boardId, 2);
    await waitForPushed(b);
    await pullNow(a);
    await expect.poll(async () => (await readScene(a, boardId))?.elements, { timeout: SYNC_TIMEOUT }).toBe(2);
    await drawRectangle(a, { x: 300, y: 560 }, 80);
    await waitForSaved(a, boardId, 3);
    await waitForPushed(a);
    await pullNow(b);
    await expect.poll(async () => (await readScene(b, boardId))?.elements, { timeout: SYNC_TIMEOUT }).toBe(3);

    // Borrar todo en A: las lápidas llegan a B.
    await a.locator(".excalidraw canvas").last().click({ position: { x: 900, y: 650 } });
    await a.keyboard.press("ControlOrMeta+a");
    await a.keyboard.press("Delete");
    await waitForSaved(a, boardId, 0);
    await waitForPushed(a);
    await pullNow(b);
    await expect.poll(async () => (await readScene(b, boardId))?.elements, { timeout: SYNC_TIMEOUT }).toBe(0);
  });

  test("trash and images sync; offline edits catch up", async ({ browser }) => {
    const [a, b] = await twoDevices(browser);

    await a.getByTestId("import-input").setInputFiles(IMAGE_FIXTURE);
    const imported = card(a, "photo");
    await expect(imported).toBeVisible();
    await waitForPushed(a);

    await pullNow(b);
    await expect(card(b, "photo")).toBeVisible({ timeout: SYNC_TIMEOUT });
    const boardId = (await card(b, "photo").getByRole("link").first().getAttribute("href"))!.split("/").pop()!;
    await expect.poll(async () => (await readScene(b, boardId))?.fileIds, { timeout: SYNC_TIMEOUT }).toEqual(["e2e-image-1"]);
    await expect
      .poll(
        () =>
          b.evaluate(async () => {
            const db = await new Promise<IDBDatabase>((resolve, reject) => {
              const request = indexedDB.open("trazo");
              request.onsuccess = () => resolve(request.result);
              request.onerror = () => reject(request.error);
            });
            const file = await new Promise<{ data: ArrayBuffer } | undefined>((resolve, reject) => {
              const request = db.transaction("files").objectStore("files").get("e2e-image-1");
              request.onsuccess = () => resolve(request.result);
              request.onerror = () => reject(request.error);
            });
            db.close();
            return file?.data.byteLength ?? 0;
          }),
        { timeout: SYNC_TIMEOUT },
      )
      .toBeGreaterThan(0);

    // Sin red en A: va a la papelera; al volver la conexión, B lo ve.
    await a.context().setOffline(true);
    await imported.getByRole("button", { name: "Acciones de “photo”" }).click();
    await a.getByRole("menuitem", { name: "Mover a la papelera" }).click();
    await expect(imported).toBeHidden();
    await a.context().setOffline(false);
    await pullNow(a);
    await waitForPushed(a);

    await pullNow(b);
    await expect(card(b, "photo")).toBeHidden({ timeout: SYNC_TIMEOUT });
    await b.getByRole("link", { name: /Papelera/ }).first().click();
    await expect(card(b, "photo")).toBeVisible();
  });

  test("a stroke drawn right before the tab hides still reaches the other device", async ({ browser }) => {
    const [a, b] = await twoDevices(browser);
    const boardId = await createBoardFromDashboard(a);
    await waitForPushed(a);

    // Una pasada sigue en curso (pull lento) y la pestaña se oculta antes del autoguardado
    // (300 ms): el último push espera a los dos en vez de perder el trazo.
    await a.route("**/api/sync/pull*", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, SLOW_PULL_MS));
      await route.continue();
    });
    await pullNow(a);
    await drawRectangle(a);
    await hidePage(a);
    await waitForPushed(a);
    expect((await readScene(a, boardId))?.elements).toBe(1);

    await pullNow(b);
    await expect(b.getByTestId("board-card")).toHaveCount(1, { timeout: SYNC_TIMEOUT });
    await b.goto(`/b/${boardId}`);
    await waitForEditor(b);
    await expect.poll(async () => (await readScene(b, boardId))?.elements, { timeout: SYNC_TIMEOUT }).toBe(1);
  });

  test("a board created on one device opens on the other after a reload", async ({ browser }) => {
    const [a, b] = await twoDevices(browser);
    const boardId = await createBoardFromDashboard(a);
    await drawRectangle(a);
    await waitForSaved(a, boardId, 1);
    await backToDashboard(a);
    await waitForPushed(a);
    await b.reload();
    await expect(b.getByTestId("board-card")).toHaveCount(1, { timeout: SYNC_TIMEOUT });
  });
});
