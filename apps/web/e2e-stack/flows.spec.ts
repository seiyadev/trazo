import { expect, test, type Browser, type Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { readFile } from "node:fs/promises";

import {
  backToDashboard,
  card,
  createBoardFromDashboard,
  drawRectangle,
  pullNow,
  readScene,
  SYNC_TIMEOUT,
  waitForPushed,
  waitForSaved,
} from "../e2e/helpers.ts";
import { cleanupStackUsers, newStackUserKey, signInOnStack } from "./stack-auth.ts";

// Los flujos con cuenta contra el stack real: Caddy, la API en producción, Postgres y S3 (RustFS).

const IMAGE_FIXTURE = new URL("../e2e/fixtures/photo.excalidraw", import.meta.url).pathname;
const IMAGE_ID = "e2e-image-1";

test.describe.configure({ timeout: 90_000 });
test.afterAll(cleanupStackUsers);

/** Un "dispositivo" con sesión en la cuenta `key`, ya sincronizado. */
async function signedInDevice(browser: Browser, baseURL: string, key: string, name = "Ana"): Promise<Page> {
  const context = await browser.newContext();
  await signInOnStack(context, baseURL, key, name);
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByTestId("account-row").getByTestId("sync-status")).toHaveText("Sincronizado", {
    timeout: SYNC_TIMEOUT,
  });
  return page;
}

async function anonymousPage(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

/** Bytes de una imagen guardada en IndexedDB (0 si aún no llega). */
async function storedFileBytes(page: Page, fileId: string): Promise<number> {
  return page.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("trazo");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const file = await new Promise<{ data: ArrayBuffer } | undefined>((resolve, reject) => {
      const request = db.transaction("files").objectStore("files").get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return file?.data.byteLength ?? 0;
  }, fileId);
}

test("two devices sync a board with an image through S3", async ({ browser, baseURL }) => {
  const key = newStackUserKey();
  const a = await signedInDevice(browser, baseURL!, key);
  const b = await signedInDevice(browser, baseURL!, key);

  // La imagen sube con una URL firmada directo a S3 (CORS) y se confirma en la API.
  await a.getByTestId("import-input").setInputFiles(IMAGE_FIXTURE);
  await expect(card(a, "photo")).toBeVisible();
  await waitForPushed(a);

  await pullNow(b);
  await expect(card(b, "photo")).toBeVisible({ timeout: SYNC_TIMEOUT });
  // B la baja por la API (302 a S3).
  await expect.poll(() => storedFileBytes(b, IMAGE_ID), { timeout: SYNC_TIMEOUT }).toBeGreaterThan(0);
  expect(await storedFileBytes(b, IMAGE_ID)).toBe(await storedFileBytes(a, IMAGE_ID));
});

test("owner and guest draw together in a live room through Caddy", async ({ browser, baseURL }) => {
  const owner = await signedInDevice(browser, baseURL!, newStackUserKey(), "Ana Sala");
  const boardId = await createBoardFromDashboard(owner);
  await drawRectangle(owner);
  await waitForSaved(owner, boardId, 1);

  await owner.getByTestId("main-menu-trigger").click();
  await owner.getByText("Sala en vivo…").click();
  const dialog = owner.getByTestId("room-dialog");
  await dialog.getByRole("button", { name: "Abrir sala" }).click();
  const roomUrl = dialog.getByTestId("room-url");
  await expect(roomUrl).toHaveText(/\/r\/[\w-]+#k=[\w-]+$/, { timeout: SYNC_TIMEOUT });
  const url = (await roomUrl.textContent())!;
  await owner.keyboard.press("Escape");

  const guest = await anonymousPage(browser);
  await guest.goto(url);
  const room = guest.getByTestId("room-page");
  await expect(room).toHaveAttribute("data-element-count", "1", { timeout: SYNC_TIMEOUT });
  await expect(owner.getByTestId("room-presence")).toHaveAttribute("data-people", "2", { timeout: SYNC_TIMEOUT });

  await drawRectangle(guest, { x: 260, y: 180 }, 100);
  await waitForSaved(owner, boardId, 2);
  await drawRectangle(owner, { x: 600, y: 420 }, 80);
  await expect(room).toHaveAttribute("data-element-count", "3");

  await owner.getByTestId("main-menu-trigger").click();
  await owner.getByText("Sala en vivo…").click();
  await dialog.getByRole("button", { name: "Cerrar sala" }).click();
  await expect(guest.getByTestId("room-ended")).toContainText("La sala se cerró");
});

test("a read-only link opens for a visitor until the owner revokes it", async ({ browser, baseURL }) => {
  const owner = await signedInDevice(browser, baseURL!, newStackUserKey(), "Ana Comparte");
  const boardId = await createBoardFromDashboard(owner);
  await drawRectangle(owner);
  await waitForSaved(owner, boardId, 1);

  await owner.getByTestId("main-menu-trigger").click();
  await owner.getByText("Compartir solo lectura…").click();
  const dialog = owner.getByTestId("share-dialog");
  await dialog.getByRole("button", { name: "Crear enlace" }).click();
  const shareUrl = dialog.getByTestId("share-url");
  await expect(shareUrl).toHaveText(/\/s\/[\w-]+#t=[\w-]+$/, { timeout: SYNC_TIMEOUT });
  const url = (await shareUrl.textContent())!;

  const visitor = await anonymousPage(browser);
  await visitor.goto(url);
  await expect(visitor.getByTestId("share-viewer")).toHaveAttribute("data-element-count", "1", { timeout: SYNC_TIMEOUT });

  await dialog.getByRole("button", { name: "Dejar de compartir" }).click();
  await expect(dialog.getByText("Este tablero no se está compartiendo.")).toBeVisible();
  const late = await anonymousPage(browser);
  await late.goto(url);
  await expect(late.getByTestId("share-unavailable")).toContainText("Este enlace no existe o se dejó de compartir.");
});

test("a server copy is made now and downloads from S3", async ({ browser, baseURL }) => {
  const page = await signedInDevice(browser, baseURL!, newStackUserKey(), "Ana Respaldo");
  const boardId = await createBoardFromDashboard(page);
  await drawRectangle(page);
  await waitForSaved(page, boardId, 1);
  await backToDashboard(page);
  await waitForPushed(page);
  expect((await readScene(page, boardId))?.elements).toBe(1);

  await page.getByTestId("account-row").click();
  const section = page.getByRole("dialog", { name: "Ajustes" }).getByTestId("server-backups");
  await section.getByRole("button", { name: "Hacer copia ahora" }).click();
  await expect(section.getByText(/1 tablero ·/)).toBeVisible({ timeout: SYNC_TIMEOUT });

  const downloadPromise = page.waitForEvent("download");
  await section.getByRole("link", { name: /^Descargar la copia del/ }).click();
  const download = await downloadPromise;
  const entries = unzipSync(new Uint8Array(await readFile((await download.path())!)));
  const manifest = JSON.parse(strFromU8(entries["trazo.json"]!)) as { boards: { id: string }[] };
  expect(manifest.boards.map((board) => board.id)).toEqual([boardId]);
});
