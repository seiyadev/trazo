import { expect, test, type Page } from "@playwright/test";

import { expectNoA11yViolations } from "./a11y.ts";
import { signInForTest } from "./auth.ts";
import { boardIdFromUrl, createBoardFromDashboard, drawRectangle, readScene, waitForEditor, waitForSaved } from "./helpers.ts";

const SYNC_TIMEOUT = 20_000;

async function openRoomDialog(page: Page) {
  await page.getByTestId("main-menu-trigger").click();
  await page.getByText("Sala en vivo…").click();
  const dialog = page.getByTestId("room-dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe("live rooms", () => {
  // Dueño e invitado en contextos distintos, con websocket y sync de por medio.
  test.slow();

  test("a guest draws with the owner in real time until the owner closes the room", async ({ page, browser }) => {
    await page.goto("/");
    await signInForTest(page, "Ana Sala");
    await page.reload();
    const boardId = await createBoardFromDashboard(page);
    await drawRectangle(page);
    await waitForSaved(page, boardId, 1);

    const dialog = await openRoomDialog(page);
    await dialog.getByRole("button", { name: "Abrir sala" }).click();
    const urlText = dialog.getByTestId("room-url");
    await expect(urlText).toHaveText(/\/r\/[\w-]+#k=[\w-]+$/, { timeout: SYNC_TIMEOUT });
    await page.mouse.move(0, 0);
    await expectNoA11yViolations(page, { include: '[role="dialog"]' });
    const url = (await urlText.textContent())!;
    await page.keyboard.press("Escape");
    const ownerBadge = page.getByTestId("live-room-badge");
    await expect(ownerBadge).toHaveText("En vivo · 1");

    const guest = await (await browser.newContext()).newPage();
    await guest.goto(url);
    const room = guest.getByTestId("room-page");
    await expect(room).toHaveAttribute("data-element-count", "1");
    await expect(guest.getByTestId("live-room-badge")).toHaveText("En vivo · 2");
    await expect(ownerBadge).toHaveText("En vivo · 2");
    // El token va en el fragmento: nunca en la petición de la página.
    expect(new URL(guest.url()).hash).toMatch(/^#k=/);

    // Lo del invitado llega al editor del dueño y su autoguardado lo guarda.
    await drawRectangle(guest, { x: 260, y: 180 }, 100);
    await expect(room).toHaveAttribute("data-element-count", "2");
    await waitForSaved(page, boardId, 2);

    await drawRectangle(page, { x: 600, y: 420 }, 80);
    await expect(room).toHaveAttribute("data-element-count", "3");

    const again = await openRoomDialog(page);
    await expect(again).toContainText("2 personas en la sala");
    await again.getByRole("button", { name: "Cerrar sala" }).click();
    await expect(again.getByText("Este tablero no tiene una sala abierta.")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(ownerBadge).toBeHidden();

    await expect(guest.getByTestId("room-ended")).toContainText("La sala se cerró");
    await expect(room).toHaveAttribute("data-phase", "ended");
    await guest.getByTestId("room-ended").getByRole("button", { name: "Guardar copia" }).click();
    await expect(guest).toHaveURL(/\/b\//);
    await waitForEditor(guest);
    expect((await readScene(guest, boardIdFromUrl(guest)))?.elements).toBe(3);

    const late = await (await browser.newContext()).newPage();
    await late.goto(url);
    await expect(late.getByTestId("room-unavailable")).toContainText("Esta sala no existe o ya se cerró.");
  });

  test("the owner's editor joins its open room after a reload", async ({ page, browser }) => {
    await page.goto("/");
    await signInForTest(page, "Ana Vuelve");
    await page.reload();
    await createBoardFromDashboard(page);
    const dialog = await openRoomDialog(page);
    await dialog.getByRole("button", { name: "Abrir sala" }).click();
    await expect(dialog.getByTestId("room-url")).toHaveText(/#k=/, { timeout: SYNC_TIMEOUT });
    const url = (await dialog.getByTestId("room-url").textContent())!;
    await page.keyboard.press("Escape");

    await page.reload();
    await waitForEditor(page);
    await expect(page.getByTestId("live-room-badge")).toHaveText("En vivo · 1");
    const guest = await (await browser.newContext()).newPage();
    await guest.goto(url);
    await expect(guest.getByTestId("live-room-badge")).toHaveText("En vivo · 2");
    await drawRectangle(guest);
    await expect.poll(async () => (await readScene(page, boardIdFromUrl(page)))?.elements, { timeout: SYNC_TIMEOUT }).toBe(1);
  });
});

test("a room link without its token explains what is missing", async ({ page }) => {
  await page.goto("/r/abc");
  await expect(page.getByTestId("room-unavailable")).toContainText("falta la parte que va después de #");
});

test("opening a room needs an account", async ({ page }) => {
  await createBoardFromDashboard(page);
  const dialog = await openRoomDialog(page);
  await expect(dialog).toContainText("Inicia sesión en Ajustes → Cuenta para abrir una sala.");
});
