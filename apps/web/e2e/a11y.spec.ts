import { expect, test } from "@playwright/test";

import { expectNoA11yViolations, setTheme, THEMES } from "./a11y.ts";
import { card, createBoardFromDashboard, waitForEditor } from "./helpers.ts";

const FIXTURE = new URL("./fixtures/sample.excalidraw", import.meta.url).pathname;

/** La UI interna de Excalidraw (toolbar, menús, canvas) es de upstream: se audita solo lo nuestro. */
const EXCALIDRAW_UI = [".excalidraw .App-menu", ".excalidraw .layer-ui__wrapper__footer", ".excalidraw canvas"];

/**
 * Cada prueba es un contexto nuevo: el service worker se instala y avisa "Listo para usar sin
 * conexión" en cualquier momento, también a media auditoría. Se espera ese aviso y se cierra antes.
 */
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect(page.locator('[data-slot="toast"]')).not.toHaveCount(0);
  await closeToasts(page);
});

async function dashboardWithBoard(page: import("@playwright/test").Page) {
  await page.goto("/");
  await page.getByTestId("import-input").setInputFiles(FIXTURE);
  await expect(card(page, "sample")).toBeVisible();
  await closeToasts(page);
}

/**
 * Los toasts entran y salen con animación (y se van solos a los 5 s, quizá a media auditoría): se
 * cierran todos y se espera a que no quede ninguno para que axe no mida un texto semitransparente.
 */
async function closeToasts(page: import("@playwright/test").Page) {
  const toasts = page.locator('[data-slot="toast"]');
  await expect(async () => {
    if ((await toasts.count()) > 0) await toasts.first().locator('[data-slot="toast-close"]').click({ timeout: 1000 });
    await expect(toasts).toHaveCount(0, { timeout: 1000 });
  }).toPass({ timeout: 10_000 });
}

test("dashboard with an active folder and tag filter", async ({ page }) => {
  await dashboardWithBoard(page);
  await page.getByRole("button", { name: "Nueva etiqueta" }).first().click();
  await page.getByLabel("Nombre de la etiqueta").fill("Idea");
  await page.getByRole("button", { name: "Crear etiqueta" }).click();
  await page.getByRole("button", { name: /^Idea/ }).first().click();
  await expect(page.getByTestId("empty-state")).toBeVisible();
  await expectNoA11yViolations(page);
});

test("trash and its empty state", async ({ page }) => {
  await page.goto("/?view=trash");
  await expect(page.getByTestId("empty-state")).toContainText("La papelera está vacía");
  await expectNoA11yViolations(page);
});

test("folder and tag forms, including validation errors", async ({ page }) => {
  await dashboardWithBoard(page);
  await page.getByRole("button", { name: "Nueva carpeta" }).first().click();
  const folder = page.getByRole("dialog", { name: "Nueva carpeta" });
  await folder.getByRole("button", { name: "Crear carpeta" }).click();
  await expect(folder.getByLabel("Nombre de la carpeta")).toBeFocused();
  await expect(folder.getByLabel("Nombre de la carpeta")).toHaveAttribute("aria-invalid", "true");
  await expectNoA11yViolations(page, { include: '[role="dialog"]' });
  await folder.getByRole("button", { name: "Cancelar" }).click();

  await page.getByRole("button", { name: "Nueva etiqueta" }).first().click();
  const tag = page.getByRole("dialog", { name: "Nueva etiqueta" });
  await expect(tag.getByRole("radio", { name: "Morado" })).toBeChecked();
  await expectNoA11yViolations(page, { include: '[role="dialog"]' });
});

test("confirm dialog and open menus", async ({ page }) => {
  await dashboardWithBoard(page);
  await card(page, "sample").getByRole("button", { name: "Acciones de “sample”" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expectNoA11yViolations(page, { include: '[role="menu"]' });
  await page.getByRole("menuitem", { name: "Mover a la papelera" }).click();
  // Por conteo y no por rol: mientras el menú cierra, Radix oculta la tarjeta a la API de accesibilidad
  // y `card()` daría "oculta" antes de que el cambio llegue a IndexedDB.
  await expect(page.getByTestId("board-card")).toHaveCount(0);
  await page.goto("/?view=trash");
  await page.getByRole("button", { name: "Vaciar papelera" }).click();
  await expectNoA11yViolations(page, { include: '[role="alertdialog"]' });
});

test.describe("small screens", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("dashboard at 320px and the navigation sheet", async ({ page }) => {
    await dashboardWithBoard(page);
    await expectNoA11yViolations(page);

    // Con el sheet abierto, Radix oculta el resto de la página a la API de accesibilidad.
    const menuButton = page.locator('button[aria-label="Abrir menú"]');
    await expect(menuButton).toHaveAttribute("aria-expanded", "false");
    await menuButton.click();
    await expect(menuButton).toHaveAttribute("aria-expanded", "true");
    await expectNoA11yViolations(page, { include: '[role="dialog"]' });

    // Navegar cierra el menú y el foco vuelve al botón que lo abrió.
    await page.getByRole("dialog").getByRole("link", { name: /Favoritos/ }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(menuButton).toBeFocused();
  });
});

test("editor chrome (top bar, dialogs) in both themes", async ({ page }) => {
  await createBoardFromDashboard(page);
  for (const theme of THEMES) {
    await setTheme(page, theme);
    await page.reload();
    await waitForEditor(page);
    // Con el canvas montado el zoom de página se bloquea a propósito (pellizco = zoom del lienzo,
    // como excalidraw.com); se comprueba aparte que vuelve en cuanto hay un diálogo.
    await expectNoA11yViolations(page, { exclude: EXCALIDRAW_UI, disableRules: ["meta-viewport"], themes: [theme] });
  }

  await page.getByTestId("main-menu-trigger").click();
  await page.getByText("Ajustes del lápiz…").click();
  await expect(page.locator('meta[name="viewport"]')).not.toHaveAttribute("content", /user-scalable=no/);
  await expectNoA11yViolations(page, { include: '[role="dialog"]' });
});

test("not found page", async ({ page }) => {
  await page.goto("/b/does-not-exist");
  await expect(page.getByRole("heading", { level: 1, name: "No encontrado" })).toBeVisible();
  await expect(page).toHaveTitle("No encontrado · trazo");
  await expectNoA11yViolations(page);
});

test.describe("in English", () => {
  test.use({ locale: "en-US" });

  test("dashboard and settings", async ({ page }) => {
    await dashboardWithBoard(page);
    await expectNoA11yViolations(page);
    await page.getByRole("button", { name: "Settings" }).first().click();
    // La sección Cuenta cambia al responder la API: se audita ya estable.
    await expect(page.getByRole("button", { name: "Sign in with GitHub" })).toBeVisible();
    await expectNoA11yViolations(page, { include: '[role="dialog"]' });
  });
});
