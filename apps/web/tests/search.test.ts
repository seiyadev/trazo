import { describe, expect, it } from "vitest";

import {
  buildSearchText,
  collectFileIds,
  countFreedraw,
  extractSceneText,
  matchesQuery,
  normalizeForSearch,
} from "@/lib/search";

import { el, freedrawEl, imageEl, textEl } from "./helpers";

describe("search", () => {
  it("normalizes case, accents and whitespace", () => {
    expect(normalizeForSearch("  Diseño   ÁRBOL\nñandú ")).toBe("diseno arbol nandu");
  });

  it("extracts text elements and frame names, skipping deleted ones", () => {
    const elements = [
      textEl("Hola mundo"),
      textEl("borrado", { isDeleted: true }),
      el({ type: "frame", name: "Arquitectura" }),
      el({ type: "rectangle" }),
    ];
    expect(extractSceneText(elements)).toBe("Hola mundo\nArquitectura");
  });

  it("prefers the original (unwrapped) text", () => {
    expect(extractSceneText([textEl("línea\npartida", { originalText: "línea partida" })])).toBe("línea partida");
  });

  it("matches every term, accent-insensitive", () => {
    const haystack = buildSearchText("Plan de producto", [textEl("Diagrama de migración")]);
    expect(matchesQuery(haystack, "migracion plan")).toBe(true);
    expect(matchesQuery(haystack, "MIGRACIÓN")).toBe(true);
    expect(matchesQuery(haystack, "migracion kanban")).toBe(false);
    expect(matchesQuery(haystack, "   ")).toBe(true);
  });

  it("counts freehand strokes and collects image file ids", () => {
    const elements = [freedrawEl(), freedrawEl(), imageEl("a"), imageEl("a"), imageEl("b")];
    expect(countFreedraw(elements)).toBe(2);
    expect(collectFileIds(elements).sort()).toEqual(["a", "b"]);
  });
});
