import { defineConfig, minimal2023Preset } from "@vite-pwa/assets-generator/config";

// Íconos generados desde public/favicon.svg (ejecutar `pnpm icons`; la salida se commitea).
export default defineConfig({
  headLinkOptions: { preset: "2023" },
  preset: {
    ...minimal2023Preset,
    // Violeta de marca detrás de los íconos maskable/apple (iOS pinta de negro las esquinas transparentes).
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: "#754cd7" } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { background: "#754cd7" } },
  },
  images: ["public/favicon.svg"],
});
