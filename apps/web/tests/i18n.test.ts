import { Dexie } from "dexie";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NO_FOLDER, parseFilter, viewTitle, withoutStaleIds } from "@/features/dashboard/board-query";
import { errorMessage, useLocaleStore } from "@/i18n";
import { localeFromLanguages, resolveLocale } from "@/i18n/locales";
import { MESSAGES } from "@/i18n/messages";
import { createPlural } from "@/i18n/plural";
import { LANGUAGE_STORAGE_KEY } from "@/lib/constants";
import type { Folder, Tag } from "@/lib/db/types";
import { AppError, APP_ERROR_CODES } from "@/lib/errors";
import { compareText, formatBytes, formatRelative } from "@/lib/format";

const es = MESSAGES["es-MX"];
const en = MESSAGES["en-US"];

describe("locale resolution", () => {
  it("maps any regional variant to a supported locale, in preference order", () => {
    expect(localeFromLanguages(["es-ES"])).toBe("es-MX");
    expect(localeFromLanguages(["es-AR", "en-US"])).toBe("es-MX");
    expect(localeFromLanguages(["en-GB", "es-MX"])).toBe("en-US");
    expect(localeFromLanguages(["fr-FR", "es"])).toBe("es-MX");
  });

  it("falls back to English for unsupported languages", () => {
    expect(localeFromLanguages(["fr-FR", "de"])).toBe("en-US");
    expect(localeFromLanguages([])).toBe("en-US");
  });

  it("an explicit preference wins over the system", () => {
    expect(resolveLocale("en-US", ["es-MX"])).toBe("en-US");
    expect(resolveLocale("auto", ["es-MX"])).toBe("es-MX");
  });
});

describe("locale store", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    useLocaleStore.setState({ preference: "es-MX", locale: "es-MX" });
  });

  it("persists an explicit choice and clears it for auto", () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
    vi.stubGlobal("navigator", { languages: ["fr-FR"], language: "fr-FR" });

    useLocaleStore.getState().setPreference("en-US");
    expect(storage.get(LANGUAGE_STORAGE_KEY)).toBe("en-US");
    expect(useLocaleStore.getState().locale).toBe("en-US");

    useLocaleStore.getState().setPreference("auto");
    expect(storage.has(LANGUAGE_STORAGE_KEY)).toBe(false);
    // Francés no está soportado: el sistema cae a inglés.
    expect(useLocaleStore.getState().locale).toBe("en-US");
  });
});

/** Recorre el catálogo y devuelve cada hoja con su ruta ("dashboard.views.all"). */
function leaves(value: unknown, path = ""): [string, unknown][] {
  if (typeof value !== "object" || value === null) return [[path, value]];
  return Object.entries(value).flatMap(([key, child]) => leaves(child, path ? `${path}.${key}` : key));
}

describe("message catalogs", () => {
  it("have the same keys, kinds and arities", () => {
    const esLeaves = new Map(leaves(es));
    const enLeaves = new Map(leaves(en));
    expect([...enLeaves.keys()].sort()).toEqual([...esLeaves.keys()].sort());
    for (const [key, value] of esLeaves) {
      const other = enLeaves.get(key);
      expect(typeof other, key).toBe(typeof value);
      if (typeof value === "function") expect((other as () => unknown).length, key).toBe(value.length);
    }
  });

  it("have no empty strings", () => {
    for (const catalog of [es, en]) {
      for (const [key, value] of leaves(catalog)) {
        if (typeof value === "string") expect(value.trim(), key).not.toBe("");
      }
    }
  });

  it("translate every error code", () => {
    for (const code of APP_ERROR_CODES) {
      expect(es.errors[code]).toBeTruthy();
      expect(en.errors[code]).toBeTruthy();
    }
  });

  it("pluralize and format numbers per locale", () => {
    expect(es.board.count(1)).toBe("1 tablero");
    expect(es.board.count(1200)).toBe("1,200 tableros");
    expect(en.board.count(1)).toBe("1 board");
    expect(en.board.count(2)).toBe("2 boards");
    expect(en.dashboard.search.results(0)).toBe("No boards match");
    expect(es.dashboard.search.results(3)).toBe("3 tableros coinciden");
  });

  it("join lists with the locale's conjunction", () => {
    expect(es.backup.summary(2, 1, 0)).toBe("2 nuevos y 1 actualizado");
    expect(en.backup.summary(2, 1, 0)).toBe("2 new and 1 updated");
    expect(en.backup.summary(0, 0, 0)).toBe("The backup had no boards.");
  });

  it("plural helper replaces every #", () => {
    expect(createPlural("en-US")(3, { one: "# of #", other: "# of #" })).toBe("3 of 3");
  });
});

describe("error messages", () => {
  it("translates AppError codes", () => {
    expect(errorMessage(new AppError("backup/invalid-zip"), es)).toBe("El archivo no es un .zip válido.");
    expect(errorMessage(new AppError("backup/invalid-zip"), en)).toBe("The file isn’t a valid .zip.");
  });

  it("maps known storage failures, including ones Dexie wraps", () => {
    const quota = new Dexie.AbortError("aborted", new DOMException("full", "QuotaExceededError"));
    expect(errorMessage(quota, en)).toBe(en.errors.quotaExceeded);
    expect(errorMessage(new Dexie.QuotaExceededError(), en)).toBe(en.errors.quotaExceeded);
    expect(errorMessage(new Dexie.MissingAPIError(), es)).toBe(es.errors.storageUnavailable);
    expect(errorMessage(new Dexie.OpenFailedError("blocked"), es)).toBe(es.errors.storageUnavailable);
    expect(errorMessage(new Dexie.DatabaseClosedError(), es)).toBe(es.errors.databaseClosed);
  });

  it("never shows raw messages of unknown errors", () => {
    expect(errorMessage(new Error("TypeError: x is undefined"), en)).toBe(en.errors.unknown);
    expect(errorMessage("boom", es, "fallback")).toBe("fallback");
  });
});

describe("formatting", () => {
  const now = Date.UTC(2026, 11, 9, 12);

  it("relative times per locale, with a 'now' threshold", () => {
    expect(formatRelative(now - 10_000, "es-MX", now)).toBe("ahora");
    expect(formatRelative(now - 10_000, "en-US", now)).toBe("now");
    expect(formatRelative(now - 5 * 60_000, "es-MX", now)).toBe("hace 5 minutos");
    expect(formatRelative(now - 5 * 60_000, "en-US", now)).toBe("5 minutes ago");
    expect(formatRelative(now - 24 * 3600_000, "en-US", now)).toBe("yesterday");
  });

  it("bytes with the locale's decimal separator", () => {
    expect(formatBytes(512, "en-US")).toBe("512 B");
    expect(formatBytes(1536, "en-US")).toBe("1.5 KB");
    expect(formatBytes(5 * 1024 ** 3, "es-MX")).toBe("5 GB");
  });

  it("natural, case-insensitive order", () => {
    const titles = ["Tablero 10", "tablero 2", "Árbol"];
    expect([...titles].sort((a, b) => compareText(a, b, "es-MX"))).toEqual(["Árbol", "tablero 2", "Tablero 10"]);
  });
});

describe("view titles and stale filters", () => {
  const folders = [{ id: "f1", name: "Clientes" }] as Folder[];
  const tags = [{ id: "t1", name: "Ideas" }] as Tag[];
  const filter = (query: string) => parseFilter(new URLSearchParams(query));

  it("titles each view in the active language", () => {
    expect(viewTitle(filter(""), folders, en)).toBe("All boards");
    expect(viewTitle(filter("view=trash"), folders, es)).toBe("Papelera");
    expect(viewTitle(filter(`folder=${NO_FOLDER}`), folders, en)).toBe("No folder");
    expect(viewTitle(filter("folder=f1"), folders, en)).toBe("Clientes");
  });

  it("drops deleted folders and tags from the URL", () => {
    expect(withoutStaleIds(new URLSearchParams("folder=f1&tags=t1"), folders, tags)).toBeNull();
    expect(withoutStaleIds(new URLSearchParams("folder=gone&q=x"), folders, tags)?.toString()).toBe("q=x");
    expect(withoutStaleIds(new URLSearchParams("tags=t1,gone"), folders, tags)?.toString()).toBe("tags=t1");
    expect(withoutStaleIds(new URLSearchParams(`folder=${NO_FOLDER}`), folders, tags)).toBeNull();
  });
});
