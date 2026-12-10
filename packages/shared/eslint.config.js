import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  globalIgnores(["dist"]),
  {
    files: ["**/*.ts"],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    // Lo comparten el navegador y Node: nada específico de una plataforma.
    languageOptions: { globals: globals["shared-node-browser"] },
  },
]);
