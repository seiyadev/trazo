import { expect, type Page } from "@playwright/test";

export interface StoredScene {
  elements: number;
  types: string[];
  fileIds: string[];
}

/** Lee una escena directamente de IndexedDB (lo que sobrevive a una recarga). */
export async function readScene(page: Page, boardId: string): Promise<StoredScene | null> {
  return page.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("trazo");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const scene = await new Promise<{ elements: { type: string }[]; fileIds: string[] } | undefined>(
      (resolve, reject) => {
        const request = db.transaction("scenes").objectStore("scenes").get(id);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      },
    );
    db.close();
    return scene
      ? { elements: scene.elements.length, types: scene.elements.map((e) => e.type), fileIds: scene.fileIds }
      : null;
  }, boardId);
}

export function boardIdFromUrl(page: Page): string {
  const match = new URL(page.url()).pathname.match(/^\/b\/([^/]+)/);
  if (!match) throw new Error(`Not on a board: ${page.url()}`);
  return match[1];
}

/** Espera a que Excalidraw sea interactivo y el tablero indique "Guardado". */
export async function waitForEditor(page: Page) {
  await expect(page.getByTestId("board-editor")).toBeVisible();
  await expect(page.locator(".excalidraw canvas").first()).toBeVisible();
  await expect(page.getByTestId("editor-top-bar").getByRole("status")).toContainText("Guardado");
}

export async function createBoardFromDashboard(page: Page): Promise<string> {
  await page.goto("/");
  await page.getByRole("button", { name: "Nuevo tablero" }).first().click();
  await expect(page).toHaveURL(/\/b\//);
  await waitForEditor(page);
  return boardIdFromUrl(page);
}

/** Arrastra un rectángulo con el atajo de teclado "r". */
export async function drawRectangle(page: Page, from = { x: 420, y: 320 }, size = 160) {
  await page.keyboard.press("r");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + size / 2, from.y + size / 3, { steps: 4 });
  await page.mouse.move(from.x + size, from.y + size / 2, { steps: 4 });
  await page.mouse.up();
}

export async function waitForSaved(page: Page, boardId: string, elements: number) {
  await expect.poll(async () => (await readScene(page, boardId))?.elements, { timeout: 10_000 }).toBe(elements);
  await expect(page.getByTestId("editor-top-bar").getByRole("status")).toContainText("Guardado");
}

export async function backToDashboard(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

export const card = (page: Page, title: string | RegExp) =>
  page.getByTestId("board-card").filter({ has: page.getByRole("heading", { name: title }) });
