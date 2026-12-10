import type { Page } from "@playwright/test";

/** Inicia sesión con el endpoint del e2e: emite una sesión real en la cookie del contexto. */
export async function signInForTest(page: Page, name = "Ana"): Promise<string> {
  const key = `e2e-${crypto.randomUUID().slice(0, 12)}`;
  const origin = new URL(page.url() === "about:blank" ? "http://localhost:4173" : page.url()).origin;
  const response = await page.request.post("/api/auth/test/sign-in", {
    data: { key, name },
    headers: { Origin: origin },
  });
  if (!response.ok()) throw new Error(`test sign-in failed: ${response.status()}`);
  return key;
}
