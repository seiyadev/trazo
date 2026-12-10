import { expect, test, type Page } from "@playwright/test";

import { expectNoA11yViolations } from "./a11y.ts";
import { signInForTest } from "./auth.ts";
import { boardIdFromUrl, card, createBoardFromDashboard, drawRectangle, readScene, waitForEditor, waitForSaved } from "./helpers.ts";

const SYNC_TIMEOUT = 20_000;
const IMAGE_FIXTURE = new URL("./fixtures/photo.excalidraw", import.meta.url).pathname;

async function openShareDialog(page: Page) {
  await page.getByTestId("main-menu-trigger").click();
  await page.getByText("Compartir solo lectura…").click();
  const dialog = page.getByTestId("share-dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe("read-only links", () => {
  // Dueño y visitante en contextos distintos, con sync de por medio.
  test.slow();

  test("the owner shares, a visitor watches it change and saves a copy, then the owner revokes", async ({ page, browser }) => {
    await page.goto("/");
    await signInForTest(page, "Ana Comparte");
    await page.reload();
    const boardId = await createBoardFromDashboard(page);
    await drawRectangle(page);
    await waitForSaved(page, boardId, 1);

    const dialog = await openShareDialog(page);
    await dialog.getByRole("button", { name: "Crear enlace" }).click();
    const urlText = dialog.getByTestId("share-url");
    await expect(urlText).toHaveText(/\/s\/[\w-]+#t=[\w-]+$/, { timeout: SYNC_TIMEOUT });
    // Sin hover: el cambio de tema a media transición de un botón resaltado da contrastes falsos.
    await page.mouse.move(0, 0);
    await expectNoA11yViolations(page, { include: '[role="dialog"]' });
    const url = (await urlText.textContent())!;
    await page.keyboard.press("Escape");

    const visitor = await (await browser.newContext()).newPage();
    await visitor.goto(url);
    const viewer = visitor.getByTestId("share-viewer");
    await expect(viewer).toHaveAttribute("data-element-count", "1");
    await expect(visitor.getByTestId("shared-top-bar")).toContainText("Solo lectura");
    // El token va en el fragmento: nunca en la petición de la página.
    expect(new URL(visitor.url()).hash).toMatch(/^#t=/);

    await drawRectangle(page, { x: 260, y: 180 }, 100);
    await waitForSaved(page, boardId, 2);
    await expect
      .poll(
        async () => {
          await visitor.evaluate(() => window.dispatchEvent(new Event("focus")));
          return viewer.getAttribute("data-element-count");
        },
        { timeout: SYNC_TIMEOUT },
      )
      .toBe("2");

    await visitor.getByTestId("shared-top-bar").getByRole("button", { name: "Guardar copia" }).click();
    await expect(visitor).toHaveURL(/\/b\//);
    await waitForEditor(visitor);
    expect((await readScene(visitor, boardIdFromUrl(visitor)))?.elements).toBe(2);

    const again = await openShareDialog(page);
    await again.getByRole("button", { name: "Dejar de compartir" }).click();
    await expect(again.getByText("Este tablero no se está compartiendo.")).toBeVisible();

    const late = await (await browser.newContext()).newPage();
    await late.goto(url);
    await expect(late.getByTestId("share-unavailable")).toContainText("Este enlace no existe o se dejó de compartir.");
  });
});

test("a shared board shows its images", async ({ page, browser }) => {
  test.slow();
  await page.goto("/");
  await signInForTest(page, "Ana Imagen");
  await page.reload();
  await page.getByTestId("import-input").setInputFiles(IMAGE_FIXTURE);
  await card(page, "photo").getByRole("link").first().click();
  await waitForEditor(page);

  const dialog = await openShareDialog(page);
  await dialog.getByRole("button", { name: "Crear enlace" }).click();
  await expect(dialog.getByTestId("share-url")).toHaveText(/#t=/, { timeout: SYNC_TIMEOUT });
  const url = (await dialog.getByTestId("share-url").textContent())!;

  const visitor = await (await browser.newContext()).newPage();
  // La imagen sube después del tablero: el visitante vuelve a mirar hasta que está.
  await expect
    .poll(
      async () => {
        await visitor.goto(url);
        await expect(visitor.getByTestId("share-viewer")).toBeVisible();
        return visitor.getByTestId("share-viewer").getAttribute("data-file-count");
      },
      { timeout: SYNC_TIMEOUT },
    )
    .toBe("1");
});

test("a link without its token says what is missing", async ({ page }) => {
  await page.goto("/s/abc123");
  await expect(page.getByTestId("share-unavailable")).toContainText("falta la parte que va después de #");
  await expectNoA11yViolations(page);
});

test("sharing asks to sign in first", async ({ page }) => {
  await createBoardFromDashboard(page);
  const dialog = await openShareDialog(page);
  await expect(dialog.getByText("Inicia sesión en Ajustes → Cuenta para compartir tableros.")).toBeVisible();
});
