import { expect, test } from "@playwright/test";

test("dashboard loads with the brand and an empty state", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Trazo");
  await expect(page.getByRole("heading", { level: 1, name: "Todos los tableros" })).toBeVisible();
  await expect(page.getByTestId("empty-state")).toContainText("Crea tu primer tablero");
});
