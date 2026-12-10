import { expect, test } from "@playwright/test";

import { card, createBoardFromDashboard, drawRectangle, readScene, waitForEditor, waitForSaved } from "./helpers.ts";

const FIXTURE = new URL("./fixtures/sample.excalidraw", import.meta.url).pathname;

test.skip(({ isMobile }) => isMobile, "Recorridos con teclado físico: escritorio");

test("the skip link and '/' reach the boards and the search", async ({ page, browserName }) => {
  await page.goto("/");
  const skip = page.getByRole("link", { name: "Saltar a los tableros" });
  // Safari solo lleva Tab a los enlaces con la opción del sistema activada.
  if (browserName === "chromium") await page.keyboard.press("Tab");
  else await skip.focus();
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.locator("main#boards")).toBeFocused();

  await page.keyboard.press("/");
  await expect(page.getByRole("searchbox", { name: "Buscar tableros" })).toBeFocused();
});

test("search announces how many boards match", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("import-input").setInputFiles(FIXTURE);
  await expect(card(page, "sample")).toBeVisible();
  await page.getByRole("searchbox", { name: "Buscar tableros" }).fill("sample");
  await expect(page.locator("search [role=status]")).toHaveText("1 tablero coincide");
  await page.getByRole("button", { name: "Borrar búsqueda" }).click();
  await expect(page.getByRole("searchbox", { name: "Buscar tableros" })).toBeFocused();
});

test("moving a board to the trash keeps keyboard focus in the grid", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("import-input").setInputFiles([FIXTURE, FIXTURE]);
  await expect(page.getByTestId("board-card")).toHaveCount(2);

  const first = page.getByTestId("board-card").first();
  await first.getByRole("button", { name: /^Acciones de/ }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Mover a la papelera" }).press("Enter");
  await expect(page.getByTestId("board-card")).toHaveCount(1);
  // El foco pasa a la tarjeta que ocupa su lugar, no a <body>.
  await expect(page.getByTestId("board-card").first().getByRole("link")).toBeFocused();
});

test("keys pressed inside a dialog never reach the canvas behind it", async ({ page }) => {
  const boardId = await createBoardFromDashboard(page);
  await drawRectangle(page);
  await waitForSaved(page, boardId, 1);
  await page.keyboard.press("ControlOrMeta+a");

  await page.getByTestId("main-menu-trigger").click();
  await page.getByText("Ajustes del lápiz…").click();
  const dialog = page.getByRole("dialog", { name: "Ajustes del lápiz" });
  await dialog.getByRole("button", { name: "Cerrar" }).focus();
  await page.keyboard.press("Delete");
  await page.keyboard.press("e");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // Ni se borró la selección ni cambió la herramienta (la "e" de borrador).
  expect(await readScene(page, boardId)).toMatchObject({ elements: 1 });
  await expect(page.getByTestId("toolbar-eraser")).not.toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("toolbar-eraser")).not.toBeChecked();
});

test("returning from a board restores the view and focuses its card", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("import-input").setInputFiles(FIXTURE);
  await page.getByRole("link", { name: /Favoritos/ }).first().click();
  await page.getByRole("link", { name: /Todos/ }).first().click();
  await page.getByRole("searchbox", { name: "Buscar tableros" }).fill("sample");

  await card(page, "sample").getByRole("link").click();
  await waitForEditor(page);
  await page.getByTestId("editor-top-bar").getByRole("button", { name: "Tableros" }).click();

  await expect(page).toHaveURL(/\?q=sample$/);
  await expect(card(page, "sample").getByRole("link")).toBeFocused();
});
