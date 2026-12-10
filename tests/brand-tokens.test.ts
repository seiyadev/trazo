import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/** Declaraciones `--nombre: valor;` de un CSS, normalizando comillas y espacios. */
function declarations(css: string): Map<string, string> {
  const result = new Map<string, string>();
  for (const [, name, value] of css.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
    result.set(name, value.replace(/'/g, '"').replace(/\s+/g, " ").trim());
  }
  return result;
}

describe("brand tokens", () => {
  const brand = declarations(read("src/styles/brand-tokens.css"));
  const app = declarations(read("src/styles/globals.css"));

  // Tailwind y la marca comparten estos nombres de variable; si difieren, una gana en silencio.
  const shared = [...app.keys()].filter((name) => /^--(font|radius)-/.test(name) && brand.has(name));

  it("shares the font and radius variables with the brand", () => {
    expect(shared).toEqual(
      expect.arrayContaining(["--font-display", "--font-body", "--font-mono", "--radius-card", "--radius-control"]),
    );
  });

  it.each(shared)("%s matches the brand value", (name) => {
    expect(app.get(name)).toBe(brand.get(name));
  });

  it("maps every semantic color to a brand or app variable, never a raw hex", () => {
    const colors = [...app.entries()].filter(([name]) => name.startsWith("--color-"));
    expect(colors.length).toBeGreaterThan(40);
    for (const [name, value] of colors) expect(value, name).toMatch(/^var\(--[\w-]+\)$/);
  });
});
