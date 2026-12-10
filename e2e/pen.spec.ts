import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

import {
  createBoardFromDashboard,
  openMainMenu,
  readDeviceSettings,
  readElements,
  readViewport,
  savedViewportAfter,
  saveNow,
  type StoredViewport,
  waitForEditor,
} from "./helpers.ts";
import {
  canvasCenter,
  drag,
  FINGER_A,
  FINGER_B,
  PEN_ID,
  penHover,
  penLeave,
  penTap,
  pointerDown,
  pointerMove,
  pointerUp,
  type Spot,
} from "./pointer.ts";

const offset = (from: Spot, dx: number, dy: number): Spot => ({ x: from.x + dx, y: from.y + dy });

/** Tablero nuevo con el modo lápiz encendido (por un toque del lápiz) y el viewport inicial guardado. */
async function penModeBoard(page: Page) {
  const boardId = await createBoardFromDashboard(page);
  const center = await canvasCenter(page);
  await penTap(page, center);
  await expect(page.locator(".ToolIcon__penMode input")).toBeChecked();
  const initial = await savedViewportAfter(page, boardId, null);
  return { boardId, center, initial };
}

async function selectFreedraw(page: Page) {
  await page.keyboard.press("p");
  await expect(page.getByRole("radio", { name: "Dibujar" })).toBeChecked();
}

/** Punto de escena bajo un punto de pantalla (misma fórmula que Excalidraw). */
async function sceneAt(page: Page, at: Spot, viewport: StoredViewport): Promise<Spot> {
  const box = (await page.locator("canvas.excalidraw__canvas.interactive").boundingBox())!;
  return { x: (at.x - box.x) / viewport.zoom - viewport.scrollX, y: (at.y - box.y) / viewport.zoom - viewport.scrollY };
}

test("a pen tap turns pen mode on, and turning it off sticks", async ({ page }) => {
  await createBoardFromDashboard(page);
  const center = await canvasCenter(page);

  await penTap(page, center);
  await expect.poll(() => readDeviceSettings(page)).toMatchObject({ penMode: true, penDetected: true });
  await expect(page.locator(".ToolIcon__penMode input")).toBeChecked();

  // Tras recargar, el botón de modo lápiz de Excalidraw sigue visible y activo.
  await page.reload();
  await waitForEditor(page);
  await expect(page.locator(".ToolIcon__penMode input")).toBeChecked();

  await openMainMenu(page);
  await page.getByText("Desactivar modo lápiz").click();
  await expect.poll(() => readDeviceSettings(page)).toMatchObject({ penMode: false, penDetected: true });

  // Apagado a mano: ni recargar ni volver a tocar con el lápiz lo reactiva.
  await page.reload();
  await waitForEditor(page);
  await expect(page.locator(".ToolIcon__penMode input")).not.toBeChecked();
  await penTap(page, await canvasCenter(page));
  await openMainMenu(page);
  await expect(page.getByText("Activar modo lápiz")).toBeVisible();
  expect(await readDeviceSettings(page)).toMatchObject({ penMode: false, penDetected: true });
});

test("in pen mode a finger pans instead of drawing, and the pen draws with pressure", async ({ page }) => {
  const { boardId, center, initial } = await penModeBoard(page);
  await selectFreedraw(page);

  await drag(page, "touch", FINGER_A, [center, offset(center, 40, 20), offset(center, 80, 40)]);
  const panned = await savedViewportAfter(page, boardId, initial);

  expect(panned.zoom).toBe(initial.zoom);
  expect(panned.scrollX - initial.scrollX).toBeCloseTo(80 / initial.zoom);
  expect(panned.scrollY - initial.scrollY).toBeCloseTo(40 / initial.zoom);
  expect(await readElements(page, boardId)).toEqual([]);

  await drag(page, "pen", PEN_ID, [center, offset(center, 30, 10), offset(center, 60, 30), offset(center, 90, 20)]);
  await expect.poll(() => readElements(page, boardId)).toHaveLength(1);

  const [stroke] = await readElements(page, boardId);
  expect(stroke.type).toBe("freedraw");
  expect(stroke.simulatePressure).toBe(false);
  expect(stroke.pressures).toBe(stroke.points);
});

test("in pen mode two fingers pinch-zoom around their midpoint", async ({ page }) => {
  const { boardId, center, initial } = await penModeBoard(page);
  const anchor = await sceneAt(page, center, initial);

  await pointerDown(page, "touch", FINGER_A, offset(center, -50, 0));
  await pointerDown(page, "touch", FINGER_B, offset(center, 50, 0));
  for (const spread of [70, 85, 100]) {
    await pointerMove(page, "touch", FINGER_A, offset(center, -spread, 0));
    await pointerMove(page, "touch", FINGER_B, offset(center, spread, 0));
  }
  await pointerUp(page, "touch", FINGER_A, offset(center, -100, 0));
  await pointerUp(page, "touch", FINGER_B, offset(center, 100, 0));

  await expect(page.locator(".reset-zoom-button")).toHaveText("200%");
  const zoomed = await savedViewportAfter(page, boardId, initial);
  expect(zoomed.zoom).toBeCloseTo(2);

  const after = await sceneAt(page, center, zoomed);
  expect(after.x).toBeCloseTo(anchor.x);
  expect(after.y).toBeCloseTo(anchor.y);
});

test("the pen cancels a finger pan, and a palm mid-stroke does not cut the stroke", async ({ page }) => {
  const { boardId, center, initial } = await penModeBoard(page);
  await selectFreedraw(page);

  // Palma apoyada antes del lápiz: desplaza, y deja de hacerlo en cuanto el lápiz toca.
  await pointerDown(page, "touch", FINGER_A, offset(center, 200, 100));
  await pointerMove(page, "touch", FINGER_A, offset(center, 230, 100));
  await pointerDown(page, "pen", PEN_ID, center);
  const beforePalmMoves = await savedViewportAfter(page, boardId, initial);
  await pointerMove(page, "touch", FINGER_A, offset(center, 300, 150));
  await pointerUp(page, "touch", FINGER_A, offset(center, 300, 150));

  // Otra palma a mitad del trazo.
  await pointerMove(page, "pen", PEN_ID, offset(center, 20, 10));
  await pointerDown(page, "touch", FINGER_B, offset(center, 150, 150));
  await pointerUp(page, "touch", FINGER_B, offset(center, 150, 150));
  for (const dx of [40, 60, 80, 100]) await pointerMove(page, "pen", PEN_ID, offset(center, dx, 10));
  await pointerUp(page, "pen", PEN_ID, offset(center, 100, 10));

  // El guardado de arriba ya escribió el trazo a medias: se espera al trazo completo.
  await expect.poll(async () => (await readElements(page, boardId))[0]?.points ?? 0).toBeGreaterThanOrEqual(6);
  const elements = await readElements(page, boardId);
  expect(elements).toHaveLength(1);
  expect(elements[0].type).toBe("freedraw");

  await saveNow(page);
  await expect(page.getByTestId("editor-top-bar").getByRole("status")).toContainText("Guardado");
  expect(await readViewport(page, boardId)).toEqual(beforePalmMoves);
});

test("pen settings: one-finger pan can be turned off from the editor menu", async ({ page }) => {
  const { boardId, center, initial } = await penModeBoard(page);

  await openMainMenu(page);
  await page.getByText("Ajustes del lápiz…").click();
  const dialog = page.getByRole("dialog", { name: "Ajustes del lápiz" });
  const toggle = dialog.getByRole("switch", { name: "Mover el lienzo con un dedo" });
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect.poll(() => readDeviceSettings(page)).toMatchObject({ oneFingerPan: false });
  // Con el botón y no con Escape: Escape cierra antes el aviso "Listo para usar sin conexión" si está abierto.
  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await expect(dialog).toBeHidden();

  // Un dedo ya no mueve el lienzo...
  await drag(page, "touch", FINGER_A, [center, offset(center, 60, 0), offset(center, 120, 0)]);
  await saveNow(page);
  await expect(page.getByTestId("editor-top-bar").getByRole("status")).toContainText("Guardado");
  expect(await readViewport(page, boardId)).toEqual(initial);

  // ...pero dos dedos siguen haciendo zoom.
  await pointerDown(page, "touch", FINGER_A, offset(center, -50, 0));
  await pointerDown(page, "touch", FINGER_B, offset(center, 50, 0));
  await pointerMove(page, "touch", FINGER_B, offset(center, 150, 0));
  await pointerUp(page, "touch", FINGER_A, offset(center, -50, 0));
  await pointerUp(page, "touch", FINGER_B, offset(center, 150, 0));
  await expect(page.locator(".reset-zoom-button")).toHaveText("200%");
});

test("the pen section of the settings dialog has no accessibility violations", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Ajustes" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Ajustes" });
  await expect(dialog.getByRole("switch", { name: "Mover el lienzo con un dedo" })).toBeChecked();
  // Durante la animación de entrada el texto aún es semitransparente y axe mide un contraste falso.
  await dialog.evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((a) => a.finished)));

  const results = await new AxeBuilder({ page }).include('[data-testid="pen-settings"]').analyze();
  expect(results.violations, results.violations.map((v) => v.id).join(", ")).toEqual([]);
});

test("pen hover previews the freedraw stroke size", async ({ page }) => {
  const { center } = await penModeBoard(page);
  const preview = page.getByTestId("pen-hover-preview");
  await selectFreedraw(page);

  await penHover(page, center);
  await expect(preview).toBeVisible();
  // Ancho por defecto de Excalidraw (2) a zoom 100%: ≈ 6 × 2 px.
  const box = (await preview.boundingBox())!;
  expect(box.width).toBeCloseTo(12, 0);
  expect(box.x + box.width / 2).toBeCloseTo(center.x, 0);

  await pointerDown(page, "pen", PEN_ID, center);
  await expect(preview).toBeHidden();
  await pointerUp(page, "pen", PEN_ID, center);

  await penHover(page, offset(center, 10, 10));
  await expect(preview).toBeVisible();
  await penLeave(page, offset(center, 10, 10));
  await expect(preview).toBeHidden();

  // Otra herramienta: nada que previsualizar.
  await page.keyboard.press("r");
  await penHover(page, center);
  await expect(preview).toBeHidden();

  // Con el ajuste apagado tampoco.
  await selectFreedraw(page);
  await openMainMenu(page);
  await page.getByText("Ajustes del lápiz…").click();
  const dialog = page.getByRole("dialog", { name: "Ajustes del lápiz" });
  await dialog.getByRole("switch", { name: "Vista previa del trazo" }).click();
  await expect.poll(() => readDeviceSettings(page)).toMatchObject({ penHoverPreview: false });
  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await penHover(page, center);
  await expect(preview).toBeHidden();
});
