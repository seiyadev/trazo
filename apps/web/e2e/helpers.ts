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
  await expect(page.getByTestId("save-status")).toContainText("Guardado");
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
  await expect(page.getByTestId("save-status")).toContainText("Guardado");
}

export async function backToDashboard(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

export const card = (page: Page, title: string | RegExp) =>
  page.getByTestId("board-card").filter({ has: page.getByRole("heading", { name: title }) });

/** Lee un registro cualquiera de IndexedDB tal como quedó guardado. */
async function readRecord<T>(page: Page, store: string, key: string): Promise<T | undefined> {
  return page.evaluate(
    async ({ store, key }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("trazo");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const value = await new Promise<unknown>((resolve, reject) => {
        const request = db.transaction(store).objectStore(store).get(key);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      db.close();
      return value as T | undefined;
    },
    { store, key },
  );
}

export interface StoredDeviceSettings {
  penMode: boolean;
  penDetected: boolean;
  oneFingerPan?: boolean;
  penHoverPreview?: boolean;
}

export async function readDeviceSettings(page: Page): Promise<StoredDeviceSettings | undefined> {
  const record = await readRecord<{ value: StoredDeviceSettings }>(page, "meta", "settings");
  return record?.value;
}

export interface StoredViewport {
  scrollX: number;
  scrollY: number;
  zoom: number;
}

export interface StoredElement {
  type: string;
  points: number;
  pressures: number;
  simulatePressure?: boolean;
}

interface RawScene {
  viewport: StoredViewport | null;
  elements: { type: string; points?: unknown[]; pressures?: unknown[]; simulatePressure?: boolean }[];
}

/** Cmd/Ctrl+S: guarda ya, incluido el viewport (que normalmente espera al flush). */
export async function saveNow(page: Page) {
  await page.keyboard.press("ControlOrMeta+s");
}

export async function readViewport(page: Page, boardId: string): Promise<StoredViewport | null> {
  return (await readRecord<RawScene>(page, "scenes", boardId))?.viewport ?? null;
}

/** Guarda y espera hasta que el viewport persistido sea distinto de `previous`. */
export async function savedViewportAfter(
  page: Page,
  boardId: string,
  previous: StoredViewport | null,
): Promise<StoredViewport> {
  await saveNow(page);
  let current: StoredViewport | null = null;
  await expect
    .poll(async () => {
      current = await readViewport(page, boardId);
      return JSON.stringify(current) !== JSON.stringify(previous);
    })
    .toBe(true);
  return current!;
}

export async function readElements(page: Page, boardId: string): Promise<StoredElement[]> {
  const scene = await readRecord<RawScene>(page, "scenes", boardId);
  return (scene?.elements ?? []).map((element) => ({
    type: element.type,
    points: element.points?.length ?? 0,
    pressures: element.pressures?.length ?? 0,
    simulatePressure: element.simulatePressure,
  }));
}

export async function openMainMenu(page: Page) {
  await page.getByTestId("main-menu-trigger").click();
}

/** Lo que tarda como mucho una ronda de sync entre dos dispositivos en las pruebas. */
export const SYNC_TIMEOUT = 20_000;

export async function outboxSize(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("trazo");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const count = await new Promise<number>((resolve, reject) => {
      const request = db.transaction("outbox").objectStore("outbox").count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return count;
  });
}

/** Espera a que lo local haya subido (el push sale ~2 s después del último cambio). */
export async function waitForPushed(page: Page) {
  await expect.poll(() => outboxSize(page), { timeout: SYNC_TIMEOUT }).toBe(0);
}

/** Pide una pasada como lo haría la app al recuperar la conexión. */
export async function pullNow(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
}
