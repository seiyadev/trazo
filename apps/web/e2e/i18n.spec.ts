import { expect, test } from "@playwright/test";

import { createBoardFromDashboard } from "./helpers.ts";

test("a Spanish system (es-ES) gets the es-MX interface and Excalidraw in Spanish", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "es-MX");
  await createBoardFromDashboard(page);
  await expect(page.getByTestId("toolbar-rectangle")).toHaveAttribute("aria-label", "Rectángulo");
  // Excalidraw fija su propio código (es-ES) mientras el editor está montado; al salir vuelve el de la app.
  await page.getByTestId("editor-top-bar").getByRole("button", { name: "Tableros" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "es-MX");
});

test.describe("an English system", () => {
  test.use({ locale: "en-US" });

  test("starts in English", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "en-US");
    await expect(page.getByRole("heading", { level: 1, name: "All boards" })).toBeVisible();
    await expect(page.getByTestId("empty-state")).toContainText("Create your first board");
  });
});

test.describe("an unsupported system language", () => {
  test.use({ locale: "fr-FR" });

  test("falls back to English", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "en-US");
  });
});

test("switching the language in Settings applies everywhere and persists", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Ajustes" }).first().click();
  const languages = page.getByRole("radiogroup", { name: "Idioma" });
  await expect(languages.getByRole("radio", { name: "Automático" })).toHaveAttribute("aria-checked", "true");
  // Cada idioma se nombra en sí mismo y lo declara.
  await expect(languages.getByRole("radio", { name: "English (US)" })).toHaveAttribute("lang", "en-US");

  await languages.getByRole("radio", { name: "English (US)" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en-US");
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "All boards" })).toBeVisible();

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en-US");
  await page.getByRole("button", { name: "New board" }).first().click();
  await expect(page.getByTestId("toolbar-rectangle")).toHaveAttribute("aria-label", "Rectangle");
  await expect(page.getByTestId("save-status")).toContainText("Saved");
  await expect(page.getByRole("button", { name: "Rename “Untitled”" })).toBeVisible();
  await expect(page).toHaveTitle("Untitled · trazo");
});
