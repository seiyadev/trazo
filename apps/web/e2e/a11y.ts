import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";

export type Theme = "dark" | "light";
export const THEMES: readonly Theme[] = ["dark", "light"];

/** Aplica el tema guardado sin recargar (lo mismo que hace la app al elegirlo en Ajustes). */
export async function setTheme(page: Page, theme: Theme) {
  await page.evaluate((value) => {
    localStorage.setItem("trazo:theme", value);
    document.documentElement.dataset.theme = value;
  }, theme);
}

/**
 * Durante las animaciones de entrada el texto aún es semitransparente y axe mide contrastes falsos.
 * Una animación cancelada (el elemento se desmontó) rechaza `finished`: también cuenta como terminada.
 */
export async function settleAnimations(scope: Locator) {
  await scope.evaluate((element) =>
    Promise.all(
      element
        .getAnimations({ subtree: true })
        // Las infinitas (spinners) nunca terminan.
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => {})),
    ),
  );
}

/**
 * Corre axe (WCAG 2.x A/AA) en cada tema. `include` limita el análisis (p. ej. un diálogo);
 * `exclude` deja fuera lo que no es nuestro (el canvas y la UI interna de Excalidraw).
 */
export async function expectNoA11yViolations(
  page: Page,
  {
    include,
    exclude = [],
    disableRules = [],
    themes = THEMES,
  }: { include?: string; exclude?: string[]; disableRules?: string[]; themes?: readonly Theme[] } = {},
) {
  for (const theme of themes) {
    await setTheme(page, theme);
    // Dos frames: las transiciones del cambio de tema existen hasta el siguiente cálculo de estilos.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await settleAnimations(page.locator(include ?? "body").first());
    let builder = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]);
    if (include) builder = builder.include(include);
    for (const selector of exclude) builder = builder.exclude(selector);
    if (disableRules.length) builder = builder.disableRules(disableRules);
    const { violations } = await builder.analyze();
    const summary = violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
    expect(violations, `${theme}\n${summary.join("\n")}`).toEqual([]);
  }
}
