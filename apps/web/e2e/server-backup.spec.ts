import { expect, test } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { readFile } from "node:fs/promises";

import { signInForTest } from "./auth.ts";
import { backToDashboard, createBoardFromDashboard, drawRectangle, waitForSaved } from "./helpers.ts";

test("makes a server copy of what was synced and downloads it", async ({ page }) => {
  await page.goto("/");
  await signInForTest(page, "Ana Respaldo");
  await page.reload();
  const boardId = await createBoardFromDashboard(page);
  await drawRectangle(page);
  await waitForSaved(page, boardId, 1);
  await backToDashboard(page);
  // El servidor solo respalda lo sincronizado: espera a que el tablero haya subido.
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByTestId("account-row").getByTestId("sync-status")).toHaveText("Sincronizado");

  await page.getByTestId("account-row").click();
  const section = page.getByRole("dialog", { name: "Ajustes" }).getByTestId("server-backups");
  await expect(section.getByText("Aún no hay copias en el servidor.")).toBeVisible();
  await section.getByRole("button", { name: "Hacer copia ahora" }).click();
  await expect(section.getByText(/1 tablero ·/)).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await section.getByRole("link", { name: /^Descargar la copia del/ }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^trazo-backup-\d{4}-\d{2}-\d{2}\.zip$/);
  const entries = unzipSync(new Uint8Array(await readFile((await download.path())!)));
  const manifest = JSON.parse(strFromU8(entries["trazo.json"]!)) as { boards: { id: string }[] };
  expect(manifest.boards.map((board) => board.id)).toEqual([boardId]);
});
