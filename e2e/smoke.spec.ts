import { expect, test } from "@playwright/test";

test("dashboard loads with the brand and an empty state", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("trazo");
  await expect(page.getByRole("heading", { level: 1, name: "Todos los tableros" })).toBeVisible();
  await expect(page.getByTestId("empty-state")).toContainText("Crea tu primer tablero");
});

test("ships the brand: fonts, logo, social image and theme color", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "trazo" })).toBeVisible();

  // `fonts.check` da true también si no existe ningún @font-face: `load` devuelve las caras encontradas.
  const loaded = await page.evaluate(() =>
    Promise.all(
      ["600 16px Chillax", "400 16px 'General Sans'", "400 16px 'Geist Mono'"].map(async (font) => {
        const faces = await document.fonts.load(font);
        return faces.length > 0 && faces.every((face) => face.status === "loaded");
      }),
    ),
  );
  expect(loaded).toEqual([true, true, true]);

  const og = await request.get("/og.png");
  expect(og.ok()).toBe(true);
  expect(og.headers()["content-type"]).toBe("image/png");

  // La barra del sistema sigue al tema elegido en la app, no solo al del sistema.
  await page.evaluate(() => localStorage.setItem("trazo:theme", "light"));
  await page.reload();
  const colors = await page.locator('meta[name="theme-color"]').evaluateAll((metas) =>
    metas.map((meta) => meta.getAttribute("content")),
  );
  expect(new Set(colors)).toEqual(new Set(["#fafafd"]));
});
