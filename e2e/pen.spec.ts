import { expect, test } from "@playwright/test";

import { createBoardFromDashboard, openMainMenu, readDeviceSettings, waitForEditor } from "./helpers.ts";
import { canvasCenter, penTap } from "./pointer.ts";

test("a pen tap turns pen mode on, and turning it off sticks", async ({ page }) => {
  await createBoardFromDashboard(page);
  const center = await canvasCenter(page);

  await penTap(page, center);
  await expect.poll(() => readDeviceSettings(page)).toMatchObject({ penMode: true, penDetected: true });
  await expect(page.locator(".ToolIcon__penMode input")).toBeChecked();

  // Tras recargar, el botón de modo lápiz de Excalidraw sigue visible y activo.
  await page.reload();
  await waitForEditor(page);
  await expect(page.locator(".ToolIcon__penMode input")).toBeChecked();

  await openMainMenu(page);
  await page.getByText("Desactivar modo lápiz").click();
  await expect.poll(() => readDeviceSettings(page)).toMatchObject({ penMode: false, penDetected: true });

  // Apagado a mano: ni recargar ni volver a tocar con el lápiz lo reactiva.
  await page.reload();
  await waitForEditor(page);
  await expect(page.locator(".ToolIcon__penMode input")).not.toBeChecked();
  await penTap(page, await canvasCenter(page));
  await openMainMenu(page);
  await expect(page.getByText("Activar modo lápiz")).toBeVisible();
  expect(await readDeviceSettings(page)).toMatchObject({ penMode: false, penDetected: true });
});
