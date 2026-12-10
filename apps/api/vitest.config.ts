import swc from "unplugin-swc";
import { defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";

// Sin `module`: el SDK de AWS lo apunta a una build ESM con imports sin extensión que Node no carga.
const CONDITIONS = ["source", ...defaultServerConditions.filter((condition) => condition !== "module")];

export default defineConfig({
  // Nest necesita los metadatos de decoradores para la inyección; el transform por defecto no los emite.
  plugins: [swc.vite({ module: { type: "es6" } })],
  // Usa el código fuente de @trazo/shared: las pruebas no dependen de compilarlo antes.
  resolve: { conditions: CONDITIONS },
  ssr: { resolve: { conditions: CONDITIONS } },
  test: { environment: "node", include: ["tests/**/*.test.ts"], setupFiles: ["tests/setup.ts"] },
});
