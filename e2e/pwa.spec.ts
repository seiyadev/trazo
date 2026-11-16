import { expect, test } from "@playwright/test";

import { createBoardFromDashboard, drawRectangle, waitForSaved } from "./helpers.ts";

test("serves an installable web app manifest", async ({ request }) => {
  const response = await request.get("/manifest.webmanifest");
  expect(response.ok()).toBe(true);
  const manifest = await response.json();
  expect(manifest).toMatchObject({ name: "Trazo", start_url: "/", scope: "/", display: "standalone", lang: "es" });
  expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(
    expect.arrayContaining(["192x192", "512x512"]),
  );
});

test("works offline after the first visit", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "Service worker offline checks run on Chromium");

  await page.goto("/");
  await expect(page.getByText("Listo para usar sin conexión").first()).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Todos los tableros" })).toBeVisible();

  // The editor chunk, Excalidraw and its fonts come from the precache.
  const boardId = await createBoardFromDashboard(page);
  await drawRectangle(page);
  await waitForSaved(page, boardId, 1);
});
