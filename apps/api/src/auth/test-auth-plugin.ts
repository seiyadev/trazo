import type { BetterAuthPlugin } from "better-auth";
import { createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";
import { E2E_PROVISIONING_METHOD } from "./provisioning.js";

/** Dominio reservado (RFC 2606): estos correos nunca existen fuera del e2e. */
const TEST_EMAIL_DOMAIN = "e2e.trazo.test";

const signInBodySchema = z.object({
  /** Identifica al usuario de prueba: la misma clave entra siempre como el mismo usuario. */
  key: z.string().regex(/^[a-z0-9-]{1,64}$/),
  name: z.string().min(1).max(80).optional(),
});

/**
 * Inicio de sesión sin GitHub para Playwright. Emite sesiones reales (misma cookie, mismo
 * guard), así el e2e prueba el camino de producción. El env lo prohíbe en producción.
 */
export function testAuthPlugin(): BetterAuthPlugin {
  return {
    id: "trazo-test-auth",
    endpoints: {
      testSignIn: createAuthEndpoint(
        "/test/sign-in",
        { method: "POST", body: signInBodySchema },
        async (ctx) => {
          const { key, name } = ctx.body;
          const email = `${key}@${TEST_EMAIL_DOMAIN}`;
          const adapter = ctx.context.internalAdapter;
          const existing = await adapter.findUserByEmail(email);
          const user =
            existing?.user ??
            (await adapter.createUser(
              { email, name: name ?? key, emailVerified: true },
              { method: E2E_PROVISIONING_METHOD },
            ));
          const session = await adapter.createSession(user.id);
          await setSessionCookie(ctx, { session, user });
          return ctx.json({ id: user.id });
        },
      ),
    },
  };
}
