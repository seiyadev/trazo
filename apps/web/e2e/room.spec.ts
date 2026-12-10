import { expect, type Locator, test, type Page } from "@playwright/test";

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

/**
 * Suelta una imagen PNG de un color sobre el lienzo, como arrastrarla desde el escritorio. El id
 * del archivo sale de su contenido: otro color, otra imagen.
 */
async function dropImage(page: Page, at: { x: number; y: number }, color: string) {
  const dataTransfer = await page.evaluateHandle(async (fill) => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext("2d")!;
    context.fillStyle = fill;
    context.fillRect(0, 0, 64, 64);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((png) => resolve(png!), "image/png"));
    const transfer = new DataTransfer();
    transfer.items.add(new File([blob], "color.png", { type: "image/png" }));
    return transfer;
  }, color);
  await page.locator(".excalidraw").first().dispatchEvent("drop", { dataTransfer, clientX: at.x, clientY: at.y });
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

  test("guests add images only once the owner allows it; the owner's images always reach them", async ({ page, browser }) => {
    await page.goto("/");
    await signInForTest(page, "Ana Fotos");
    await page.reload();
    const boardId = await createBoardFromDashboard(page);
    await drawRectangle(page);
    await waitForSaved(page, boardId, 1);

    const dialog = await openRoomDialog(page);
    await dialog.getByRole("button", { name: "Abrir sala" }).click();
    const urlText = dialog.getByTestId("room-url");
    await expect(urlText).toHaveText(/\/r\/[\w-]+#k=[\w-]+$/, { timeout: SYNC_TIMEOUT });
    const guestImages = dialog.getByTestId("room-guest-images");
    await expect(guestImages).toHaveAttribute("aria-checked", "false");
    const url = (await urlText.textContent())!;
    await page.keyboard.press("Escape");

    const guest = await (await browser.newContext()).newPage();
    await guest.goto(url);
    const room = guest.getByTestId("room-page");
    await expect(room).toHaveAttribute("data-element-count", "1");
    await expect(guest.getByTestId("toolbar-rectangle")).toBeVisible();
    await expect(guest.getByTestId("toolbar-image")).toHaveCount(0);

    // La imagen del dueño sube con su cuenta: el interruptor no la frena.
    const ownerImage = guest.waitForResponse((response) => /\/api\/public\/rooms\/[^/]+\/files\//.test(response.url()) && response.ok());
    await dropImage(page, { x: 500, y: 320 }, "orange");
    await expect(room).toHaveAttribute("data-element-count", "2", { timeout: SYNC_TIMEOUT });
    await ownerImage;

    const again = await openRoomDialog(page);
    await again.getByTestId("room-guest-images").click();
    await expect(again.getByTestId("room-guest-images")).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");
    await expect(guest.getByTestId("toolbar-image")).toBeVisible();

    await dropImage(guest, { x: 300, y: 420 }, "teal");
    await expect(room).toHaveAttribute("data-element-count", "3");
    await expect.poll(async () => (await readScene(page, boardId))?.fileIds.length, { timeout: SYNC_TIMEOUT }).toBe(2);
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

const PAN_PX = 1500;

/** La vista del invitado (`scrollX,scrollY`), que la página expone para las pruebas. */
async function guestScroll(room: Locator): Promise<[number, number]> {
  const [x, y] = (await room.getAttribute("data-scroll"))!.split(",").map(Number);
  return [x!, y!];
}

test("a guest sees who is in the room and follows the owner's view until they pan on their own", async ({ page, browser, isMobile }) => {
  test.skip(isMobile, "WebKit móvil no admite la rueda del ratón en Playwright");
  test.slow();
  await page.goto("/");
  await signInForTest(page, "Ana Guía");
  await page.reload();
  const boardId = await createBoardFromDashboard(page);
  await drawRectangle(page);
  await waitForSaved(page, boardId, 1);
  const dialog = await openRoomDialog(page);
  await dialog.getByRole("button", { name: "Abrir sala" }).click();
  await expect(dialog.getByTestId("room-url")).toHaveText(/#k=/, { timeout: SYNC_TIMEOUT });
  const url = (await dialog.getByTestId("room-url").textContent())!;
  await page.keyboard.press("Escape");

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(url);
  const room = guest.getByTestId("room-page");
  await expect(guest.getByTestId("live-room-badge")).toHaveText("En vivo · 2");

  await expect(room).toHaveAttribute("data-scroll", /,/);
  const [, joinedY] = await guestScroll(room);
  const ownerCanvas = page.locator(".excalidraw canvas").last();

  // El dueño baja lejos; al seguirlo, la vista del invitado salta hasta allá.
  await ownerCanvas.hover({ position: { x: 640, y: 400 } });
  await page.mouse.wheel(0, PAN_PX);
  // El dueño ya estaba: su avatar (de Excalidraw) aparece sin que se mueva, y activa el seguimiento.
  await guest.locator(".UserList__collaborator .Avatar").first().click();
  await expect(room).toHaveAttribute("data-following", /.+/);
  await expect(guest.locator(".follow-mode")).toContainText("Ana Guía");
  await expect.poll(async () => (await guestScroll(room))[1], { timeout: SYNC_TIMEOUT }).toBeLessThan(joinedY - PAN_PX / 2);

  // Y lo acompaña cuando el dueño vuelve a subir.
  const [, followedY] = await guestScroll(room);
  await ownerCanvas.hover({ position: { x: 640, y: 400 } });
  await page.mouse.wheel(0, -PAN_PX);
  await expect.poll(async () => (await guestScroll(room))[1], { timeout: SYNC_TIMEOUT }).toBeGreaterThan(followedY + PAN_PX / 2);

  // Un paneo propio deja de seguir.
  await guest.locator(".excalidraw canvas").last().hover({ position: { x: 400, y: 400 } });
  await guest.mouse.wheel(0, -300);
  await expect(room).toHaveAttribute("data-following", "");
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
