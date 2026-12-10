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

/** La isla de la sala en la barra, ya conectada, con `people` personas contando a quien mira. */
async function expectPeople(page: Page, people: number) {
  const presence = page.getByTestId("room-presence");
  await expect(presence).toHaveAttribute("data-phase", "live", { timeout: SYNC_TIMEOUT });
  await expect(presence).toHaveAttribute("data-people", String(people), { timeout: SYNC_TIMEOUT });
}

/** Abre la sala del tablero abierto y devuelve su enlace. */
async function openRoom(page: Page): Promise<string> {
  const dialog = await openRoomDialog(page);
  await dialog.getByRole("button", { name: "Abrir sala" }).click();
  await expect(dialog.getByTestId("room-url")).toHaveText(/#k=/, { timeout: SYNC_TIMEOUT });
  const url = (await dialog.getByTestId("room-url").textContent())!;
  await page.keyboard.press("Escape");
  return url;
}

/** Tono HSL (0–360) de un color `rgb()` calculado por el navegador. */
function hueOfRgb(rgb: string): number {
  const [r, g, b] = rgb.match(/\d+(\.\d+)?/g)!.slice(0, 3).map((value) => Number(value) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  const sector = max === r ? ((g - b) / delta + 6) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return sector * 60;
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
    await expectPeople(page, 1);

    const guest = await (await browser.newContext()).newPage();
    await guest.goto(url);
    const room = guest.getByTestId("room-page");
    await expect(room).toHaveAttribute("data-element-count", "1");
    await expectPeople(guest, 2);
    await expectPeople(page, 2);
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
    await expect(page.getByTestId("room-presence")).toBeHidden();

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
    await expectPeople(page, 1);
    const guest = await (await browser.newContext()).newPage();
    await guest.goto(url);
    await expectPeople(guest, 2);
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
  const url = await openRoom(page);

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(url);
  const room = guest.getByTestId("room-page");
  await expectPeople(guest, 2);

  // La lista: quien mira primero ("Tú"), luego la dueña, con su estado.
  const presence = guest.getByTestId("room-presence");
  await expect(presence).toHaveAccessibleName("En vivo: 2 personas en la sala");
  await presence.click();
  const list = guest.getByTestId("room-presence-list");
  await expect(list.getByRole("heading", { name: "En la sala · 2" })).toBeVisible();
  const members = list.getByTestId("room-member");
  await expect(members).toHaveCount(2);
  await expect(members.first()).toContainText("Tú");
  await expect(members.last()).toContainText("Ana Guía");
  await expect(members.last()).toContainText("Abrió la sala · En línea");
  await expectNoA11yViolations(guest, { include: '[data-testid="room-presence-list"]' });

  // El cursor de la dueña lleva el tono de su avatar. Excalidraw pinta cursor, selección y su propia
  // lista (oculta; sin ancho solo muestra "+N") con el mismo color: se muestra un momento para leerlo.
  const avatarHue = hueOfRgb(await members.last().locator("[data-state]").evaluate((el) => getComputedStyle(el).backgroundColor));
  const showUserList = await guest.addStyleTag({ content: ":root .excalidraw .UserList__wrapper { display: flex; min-width: 10rem; }" });
  const cursorHue = hueOfRgb(
    await guest.locator(".UserList__collaborator .Avatar").first().evaluate((el) => getComputedStyle(el).backgroundColor),
  );
  await showUserList.evaluate((style) => (style as Element).remove());
  expect(Math.abs(avatarHue - cursorHue)).toBeLessThanOrEqual(5);

  await expect(room).toHaveAttribute("data-scroll", /,/);
  const [, joinedY] = await guestScroll(room);
  const ownerCanvas = page.locator(".excalidraw canvas").last();

  // El dueño baja lejos; al seguirlo, la vista del invitado salta hasta allá.
  await ownerCanvas.hover({ position: { x: 640, y: 400 } });
  await page.mouse.wheel(0, PAN_PX);
  // La dueña ya estaba: se la sigue desde la lista, sin que se mueva.
  await list.getByRole("button", { name: "Seguir a Ana Guía" }).click();
  await expect(list).toBeHidden();
  await expect(room).toHaveAttribute("data-following", /.+/);
  await expect(guest.locator(".follow-mode")).toContainText("Ana Guía");
  await expect.poll(async () => (await guestScroll(room))[1], { timeout: SYNC_TIMEOUT }).toBeLessThan(joinedY - PAN_PX / 2);

  // Y lo acompaña cuando el dueño vuelve a subir.
  const [, followedY] = await guestScroll(room);
  await ownerCanvas.hover({ position: { x: 640, y: 400 } });
  await page.mouse.wheel(0, -PAN_PX);
  await expect.poll(async () => (await guestScroll(room))[1], { timeout: SYNC_TIMEOUT }).toBeGreaterThan(followedY + PAN_PX / 2);

  // Un paneo propio deja de seguir, y la lista lo refleja.
  await guest.locator(".excalidraw canvas").last().hover({ position: { x: 400, y: 400 } });
  await guest.mouse.wheel(0, -300);
  await expect(room).toHaveAttribute("data-following", "");
  await presence.click();
  await expect(list.getByRole("button", { name: "Seguir a Ana Guía" })).toBeVisible();

  // "Dejar de seguir" desde la lista también vuelve a la vista propia.
  await list.getByRole("button", { name: "Seguir a Ana Guía" }).click();
  await expect(room).toHaveAttribute("data-following", /.+/);
  await presence.click();
  await list.getByRole("button", { name: "Dejar de seguir a Ana Guía" }).click();
  await expect(room).toHaveAttribute("data-following", "");
});

/** Rectángulo de un elemento en la página: [izquierda, arriba, derecha, abajo]. */
async function edges(locator: Locator): Promise<[number, number, number, number]> {
  const box = (await locator.boundingBox())!;
  return [box.x, box.y, box.x + box.width, box.y + box.height];
}

test("the editor bar with its room fits on one line at every width", async ({ page, browser, isMobile }) => {
  test.skip(isMobile, "El ancho de la ventana es el del dispositivo");
  test.slow();
  await page.goto("/");
  await signInForTest(page, "Ana Ancho");
  await page.reload();
  await createBoardFromDashboard(page);
  await page.getByRole("button", { name: "Renombrar “Sin título”" }).click();
  const rename = page.getByRole("dialog", { name: "Renombrar tablero" });
  await rename.getByLabel("Nombre del tablero").fill("Proyecto final de diseño de interiores");
  await rename.getByRole("button", { name: "Guardar" }).click();
  const url = await openRoom(page);
  const guests = await Promise.all([0, 1, 2, 3].map(async () => (await browser.newContext()).newPage()));
  await Promise.all(guests.map((guest) => guest.goto(url)));
  await expectPeople(page, 5);

  const bar = page.getByTestId("editor-top-bar");
  const presence = page.getByTestId("room-presence");
  for (const [width, placement] of [[1440, "toolbar"], [1194, "toolbar"], [834, "row"], [390, "row"], [320, "row"]] as const) {
    await page.setViewportSize({ width, height: 800 });
    await expect(bar).toHaveAttribute("data-placement", placement);
    // Excalidraw vuelve a decidir su diseño móvil al cambiar el tamaño (use-excalidraw-layout-refresh).
    await expect(page.locator(".excalidraw").first()).toHaveClass(width < 730 ? /excalidraw--mobile/ : /^(?!.*excalidraw--mobile)/);
    const [left, top, right, bottom] = await edges(bar);
    expect(left, `${width}px`).toBeGreaterThanOrEqual(0);
    expect(right, `${width}px`).toBeLessThanOrEqual(width);
    // Una sola línea: la altura de una isla (con su área táctil de 44px como mucho).
    expect(bottom - top, `${width}px`).toBeLessThanOrEqual(44);
    // Los avatares nunca se recortan: el título es lo único que cede.
    const [presenceLeft, , presenceRight] = await edges(presence);
    expect(presenceLeft).toBeGreaterThanOrEqual(left);
    expect(presenceRight).toBeLessThanOrEqual(right);
    await expect(presence).toHaveAttribute("data-people", "5");
    if (placement === "row") {
      const [, , , toolbarBottom] = await edges(page.locator(".App-toolbar").first());
      expect(top, `${width}px`).toBeGreaterThanOrEqual(toolbarBottom);
    }
  }
  await Promise.all(guests.map((guest) => guest.context().close()));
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
