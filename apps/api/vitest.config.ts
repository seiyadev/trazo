import swc from "unplugin-swc";
import { defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Nest necesita los metadatos de decoradores para la inyección; el transform por defecto no los emite.
  plugins: [swc.vite({ module: { type: "es6" } })],
  // Usa el código fuente de @trazo/shared: las pruebas no dependen de compilarlo antes.
  resolve: { conditions: ["source", ...defaultServerConditions] },
  ssr: { resolve: { conditions: ["source", ...defaultServerConditions] } },
  test: { environment: "node", include: ["tests/**/*.test.ts"], setupFiles: ["tests/setup.ts"] },
});
