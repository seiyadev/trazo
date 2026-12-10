import { readFile } from "node:fs/promises";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import {
  backToDashboard,
  card,
  createBoardFromDashboard,
  drawRectangle,
  readScene,
  waitForEditor,
  waitForSaved,
} from "./helpers.ts";

const FIXTURE = new URL("./fixtures/sample.excalidraw", import.meta.url).pathname;
const PHOTO_FIXTURE = new URL("./fixtures/photo.excalidraw", import.meta.url).pathname;

test("creates a board, draws, survives a reload and shows a thumbnail", async ({ page }) => {
  const boardId = await createBoardFromDashboard(page);
  await drawRectangle(page);
  await waitForSaved(page, boardId, 1);

  await page.reload();
  await waitForEditor(page);
  expect(await readScene(page, boardId)).toMatchObject({ elements: 1, types: ["rectangle"] });

  await page.getByRole("button", { name: "Renombrar “Sin título”" }).click();
  const dialog = page.getByRole("dialog", { name: "Renombrar tablero" });
  await dialog.getByLabel("Nombre del tablero").fill("Arquitectura");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("button", { name: "Renombrar “Arquitectura”" })).toHaveText("Arquitectura");
  await expect(page).toHaveTitle("Arquitectura · trazo");

  await backToDashboard(page);
  const arquitectura = card(page, "Arquitectura");
  await expect(arquitectura).toBeVisible();
  await expect(arquitectura.locator("img")).toHaveAttribute("src", /^blob:/, { timeout: 10_000 });
});

type Rgb = [number, number, number];
interface ThumbnailSample {
  light: { center: Rgb; corner: Rgb };
  dark: { center: Rgb; corner: Rgb };
  /** La tarjeta muestra los bytes de la variante oscura. */
  showsDark: boolean;
}

/** Decodifica las dos variantes guardadas de la única miniatura y la que muestra la tarjeta. */
async function sampleThumbnail(page: Page, shownUrl: string): Promise<ThumbnailSample> {
  return page.evaluate(async (url) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("trazo");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const [record] = await new Promise<{ data: ArrayBuffer; darkData: ArrayBuffer }[]>((resolve, reject) => {
      const request = db.transaction("thumbnails").objectStore("thumbnails").getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    const sample = async (data: ArrayBuffer) => {
      const bitmap = await createImageBitmap(new Blob([data], { type: "image/png" }));
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      const at = (x: number, y: number) => Array.from(context.getImageData(x, y, 1, 1).data.slice(0, 3)) as Rgb;
      return { center: at(bitmap.width >> 1, bitmap.height >> 1), corner: at(1, 1) };
    };
    const shown = new Uint8Array(await (await fetch(url)).arrayBuffer());
    const dark = new Uint8Array(record.darkData);
    return {
      light: await sample(record.data),
      dark: await sample(record.darkData),
      showsDark: shown.length === dark.length && shown.every((byte, index) => byte === dark[index]),
    };
  }, shownUrl);
}

/** El fixture de la foto con una imagen blanca: en oscuro el papel cambia y la imagen no. */
async function whiteImageBoard(page: Page): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const white = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 8;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, 8, 8);
    return canvas.toDataURL("image/png");
  });
  const scene = JSON.parse(await readFile(PHOTO_FIXTURE, "utf8"));
  for (const file of Object.values<{ dataURL: string }>(scene.files)) file.dataURL = white;
  return { name: "blanco.excalidraw", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(scene)) };
}

test("dark theme thumbnails darken the canvas but keep the image colors", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("trazo:theme", "dark"));
  await page.reload();
  await page.getByTestId("import-input").setInputFiles(await whiteImageBoard(page));
  const thumbnail = card(page, "blanco").locator("img");
  await expect(thumbnail).toHaveAttribute("src", /^blob:/);

  const { light, dark, showsDark } = await sampleThumbnail(page, (await thumbnail.getAttribute("src"))!);
  expect(showsDark).toBe(true);
  for (const channel of [...light.corner, ...light.center]) expect(channel).toBeGreaterThan(240);
  // El papel blanco se oscurece como en el editor (#121212)…
  for (const channel of dark.corner) expect(channel).toBeLessThan(40);
  // …y la imagen blanca sigue clara: invertida con el papel quedaría igual de oscura.
  for (const channel of dark.center) expect(channel).toBeGreaterThan(200);
});

test("finds a board by the text inside it", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("import-input").setInputFiles(FIXTURE);
  await expect(card(page, "sample")).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Buscar tableros" });
  await search.fill("FIXTURE texto");
  await expect(card(page, "sample")).toBeVisible();
  await search.fill("no existe");
  await expect(page.getByTestId("empty-state")).toContainText("Ningún tablero coincide");
});

test("imports a .excalidraw file and exports it back", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("import-input").setInputFiles(FIXTURE);
  const sample = card(page, "sample");
  await expect(sample).toBeVisible();
  await expect(sample.locator("img")).toHaveAttribute("src", /^blob:/);

  await sample.getByRole("button", { name: "Acciones de “sample”" }).click();
  await page.getByRole("menuitem", { name: "Exportar" }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Archivo .excalidraw" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("sample.excalidraw");
  const json = JSON.parse(await readFile(await download.path(), "utf8"));
  expect(json.type).toBe("excalidraw");
  expect(json.elements.map((e: { id: string }) => e.id).sort()).toEqual(["rect-1", "text-1"]);
});

test("trash: undo, restore and delete forever", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("import-input").setInputFiles(FIXTURE);
  const sample = card(page, "sample");
  await expect(sample).toBeVisible();

  await sample.getByRole("button", { name: "Acciones de “sample”" }).click();
  await page.getByRole("menuitem", { name: "Mover a la papelera" }).click();
  await expect(sample).toBeHidden();
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(sample).toBeVisible();

  await sample.getByRole("button", { name: "Acciones de “sample”" }).click();
  await page.getByRole("menuitem", { name: "Mover a la papelera" }).click();
  await page.getByRole("link", { name: /Papelera/ }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Papelera" })).toBeVisible();
  await card(page, "sample").getByRole("button", { name: "Acciones de “sample”" }).click();
  await page.getByRole("menuitem", { name: "Restaurar" }).click();
  await expect(page.getByTestId("empty-state")).toContainText("La papelera está vacía");

  await page.getByRole("link", { name: /Todos/ }).first().click();
  await card(page, "sample").getByRole("button", { name: "Acciones de “sample”" }).click();
  await page.getByRole("menuitem", { name: "Mover a la papelera" }).click();
  await page.getByRole("link", { name: /Papelera/ }).first().click();
  await card(page, "sample").getByRole("button", { name: "Acciones de “sample”" }).click();
  await page.getByRole("menuitem", { name: "Eliminar para siempre…" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar para siempre" }).click();
  await expect(page.getByTestId("empty-state")).toContainText("La papelera está vacía");
});

test("folders and tags organize and filter boards", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("import-input").setInputFiles(FIXTURE);
  await expect(card(page, "sample")).toBeVisible();

  await page.getByRole("button", { name: "Nueva carpeta" }).first().click();
  await page.getByLabel("Nombre de la carpeta").fill("Clientes");
  await page.getByRole("button", { name: "Crear carpeta" }).click();
  await expect(page.getByRole("link", { name: /Clientes/ }).first()).toBeVisible();

  await page.getByRole("button", { name: "Nueva etiqueta" }).first().click();
  await page.getByLabel("Nombre de la etiqueta").fill("Idea");
  await page.getByRole("button", { name: "Crear etiqueta" }).click();

  const sample = card(page, "sample");
  await sample.getByRole("button", { name: "Acciones de “sample”" }).click();
  await page.getByRole("menuitem", { name: "Mover a carpeta" }).click();
  await page.getByRole("menuitemradio", { name: "Clientes" }).click();

  await sample.getByRole("button", { name: "Acciones de “sample”" }).click();
  await page.getByRole("menuitem", { name: "Etiquetas" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Idea" }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(sample.getByText("Idea")).toBeVisible();

  await page.getByRole("link", { name: /Clientes/ }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Clientes" })).toBeVisible();
  await expect(card(page, "sample")).toBeVisible();

  await page.getByRole("link", { name: /Sin carpeta/ }).first().click();
  await expect(page.getByTestId("empty-state")).toBeVisible();

  await page.getByRole("link", { name: /Todos/ }).first().click();
  const ideaFilter = page.getByRole("button", { name: /^Idea/ }).first();
  await expect(ideaFilter).toHaveAttribute("aria-pressed", "false");
  await ideaFilter.click();
  await expect(ideaFilter).toHaveAttribute("aria-pressed", "true");
  await expect(card(page, "sample")).toBeVisible();
  await expect(page).toHaveURL(/tags=/);
});

test("backup restores everything in a fresh browser", async ({ page, browser }) => {
  await page.goto("/");
  await page.getByTestId("import-input").setInputFiles(FIXTURE);
  await expect(card(page, "sample")).toBeVisible();

  await page.getByRole("button", { name: "Ajustes" }).first().click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar respaldo" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^trazo-backup-\d{4}-\d{2}-\d{2}\.zip$/);
  const backupPath = await download.path();

  const fresh = await browser.newContext();
  const other = await fresh.newPage();
  await other.goto("/");
  await expect(other.getByTestId("empty-state")).toContainText("Crea tu primer tablero");
  await other.getByRole("button", { name: "Ajustes" }).first().click();
  await other.getByTestId("restore-backup-input").setInputFiles(backupPath);
  await expect(other.getByText("Respaldo restaurado").first()).toBeVisible();
  await other.getByRole("dialog", { name: "Ajustes" }).getByRole("button", { name: "Cerrar" }).click();
  await expect(card(other, "sample")).toBeVisible();
  await fresh.close();
});

test("a board open in two tabs is editable in only one", async ({ page, context }) => {
  const boardId = await createBoardFromDashboard(page);
  const second = await context.newPage();
  await second.goto(`/b/${boardId}`);
  await expect(second.getByText("Este tablero está abierto en otra pestaña")).toBeVisible();

  await second.getByRole("button", { name: "Editar aquí" }).click();
  await expect(second.getByTestId("save-status")).toContainText("Guardado");
  await expect(page.getByText("Este tablero está abierto en otra pestaña")).toBeVisible();
});

test("dashboard has no accessibility violations (dark and light)", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("import-input").setInputFiles(FIXTURE);
  await expect(card(page, "sample")).toBeVisible();
  for (const theme of ["dark", "light"]) {
    await page.evaluate((value) => {
      localStorage.setItem("trazo:theme", value);
    }, theme);
    await page.reload();
    await expect(card(page, "sample")).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations, `${theme}: ${results.violations.map((v) => v.id).join(", ")}`).toEqual([]);
  }
});

test("settings dialog has no accessibility violations (dark and light)", async ({ page }) => {
  await page.goto("/");
  for (const theme of ["dark", "light"]) {
    await page.evaluate((value) => {
      localStorage.setItem("trazo:theme", value);
    }, theme);
    await page.reload();
    await page.getByRole("button", { name: "Ajustes" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Ajustes" });
    await expect(dialog.getByRole("switch", { name: "Mover el lienzo con un dedo" })).toBeChecked();
    await expect(dialog.getByRole("button", { name: "Entrar con GitHub" })).toBeVisible();
    // Durante la animación de entrada el texto aún es semitransparente y axe mide un contraste falso.
    await dialog.evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((a) => a.finished)));

    const results = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
    expect(results.violations, `${theme}: ${results.violations.map((v) => v.id).join(", ")}`).toEqual([]);
  }
});

test("editor menu: pen mode toggle and back to the boards", async ({ page }) => {
  const boardId = await createBoardFromDashboard(page);
  await drawRectangle(page);
  await waitForSaved(page, boardId, 1);

  await page.getByTestId("main-menu-trigger").click();
  await page.getByText("Activar modo lápiz").click();
  await page.getByTestId("main-menu-trigger").click();
  await expect(page.getByText("Desactivar modo lápiz")).toBeVisible();

  // Navegación dentro de la app (sin descargar la página): la miniatura se renderiza al salir.
  await page.getByTestId("dropdown-menu").getByText("Tableros", { exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Todos los tableros" })).toBeVisible();
  await expect(card(page, "Sin título").locator("img")).toHaveAttribute("src", /^blob:/);

  // El modo lápiz es una preferencia del dispositivo: se conserva al abrir otro tablero.
  await card(page, "Sin título").locator("a").click();
  await page.getByTestId("main-menu-trigger").click();
  await expect(page.getByText("Desactivar modo lápiz")).toBeVisible();
});
