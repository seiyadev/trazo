import { create } from "zustand";

import { THEME_STORAGE_KEY, type ThemeMode } from "@/lib/constants";

export type ResolvedTheme = "dark" | "light";

const lightQuery =
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: light)")
    : null;

function readStoredMode(): ThemeMode {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    if (value === "dark" || value === "light") return value;
  } catch {
    // Almacenamiento bloqueado (modo privado, sandbox): seguir el sistema.
  }
  return "auto";
}

function resolve(mode: ThemeMode): ResolvedTheme {
  if (mode !== "auto") return mode;
  return lightQuery?.matches ? "light" : "dark";
}

/**
 * La barra del sistema (theme-color) sigue al tema elegido. En auto vuelven los valores de
 * index.html, que ya cambian con prefers-color-scheme; si no, ambos toman el fondo del tema activo.
 */
function syncThemeColor(mode: ThemeMode) {
  const background = getComputedStyle(document.documentElement).getPropertyValue("--bg-default").trim();
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.dataset.systemContent ??= meta.content;
    meta.content = mode === "auto" || !background ? meta.dataset.systemContent : background;
  }
}

/** Replica el script inline de index.html: sin atributo = seguir el sistema. */
function applyToDocument(mode: ThemeMode) {
  const root = document.documentElement;
  if (mode === "auto") delete root.dataset.theme;
  else root.dataset.theme = mode;
  syncThemeColor(mode);
}

interface ThemeState {
  mode: ThemeMode;
  resolved: ResolvedTheme;
  setMode: (mode: ThemeMode) => void;
}

export const useTheme = create<ThemeState>((set) => {
  const mode = readStoredMode();
  if (typeof document !== "undefined") syncThemeColor(mode);
  lightQuery?.addEventListener("change", () => set((state) => ({ resolved: resolve(state.mode) })));

  return {
    mode,
    resolved: resolve(mode),
    setMode: (next) => {
      try {
        if (next === "auto") localStorage.removeItem(THEME_STORAGE_KEY);
        else localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // No se persiste; se aplica igualmente durante esta sesión.
      }
      applyToDocument(next);
      set({ mode: next, resolved: resolve(next) });
    },
  };
});
