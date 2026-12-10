// Solo para `pnpm auth:generate`: la CLI de better-auth lee los plugins de aquí para
// generar src/db/schema/auth.ts. Debe tener los mismos plugins que createAuth().
import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/postgres-js";

export const auth = betterAuth({
  database: drizzleAdapter(drizzle.mock(), { provider: "pg" }),
  emailAndPassword: { enabled: false },
  plugins: [passkey()],
});
