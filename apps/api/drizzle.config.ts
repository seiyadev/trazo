import { defineConfig } from "drizzle-kit";

// `pnpm db:generate` compara src/db/schema con las migraciones y escribe la siguiente en drizzle/.
// Nunca se editan migraciones ya publicadas: la API las aplica al arrancar.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  casing: "snake_case",
});
