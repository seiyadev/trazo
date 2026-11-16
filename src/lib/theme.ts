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
    // Storage blocked (private mode, sandbox): follow the system.
  }
  return "auto";
}

function resolve(mode: ThemeMode): ResolvedTheme {
  if (mode !== "auto") return mode;
  return lightQuery?.matches ? "light" : "dark";
}

/** Mirrors the inline script in index.html: no attribute = follow the system. */
function applyToDocument(mode: ThemeMode) {
  const root = document.documentElement;
  if (mode === "auto") delete root.dataset.theme;
  else root.dataset.theme = mode;
}

interface ThemeState {
  mode: ThemeMode;
  resolved: ResolvedTheme;
  setMode: (mode: ThemeMode) => void;
}

export const useTheme = create<ThemeState>((set) => {
  const mode = readStoredMode();
  lightQuery?.addEventListener("change", () => set((state) => ({ resolved: resolve(state.mode) })));

  return {
    mode,
    resolved: resolve(mode),
    setMode: (next) => {
      try {
        if (next === "auto") localStorage.removeItem(THEME_STORAGE_KEY);
        else localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Not persisted; still applied for this session.
      }
      applyToDocument(next);
      set({ mode: next, resolved: resolve(next) });
    },
  };
});
