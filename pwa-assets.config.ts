import { defineConfig, minimal2023Preset } from "@vite-pwa/assets-generator/config";

// Icons generated from public/favicon.svg (run `pnpm icons`; output is committed).
export default defineConfig({
  headLinkOptions: { preset: "2023" },
  preset: {
    ...minimal2023Preset,
    // Brand violet behind maskable/apple icons (iOS paints transparent corners black).
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: "#754cd7" } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { background: "#754cd7" } },
  },
  images: ["public/favicon.svg"],
});
