import type { Page } from "@playwright/test";

/**
 * Inicia sesión con el endpoint del e2e: emite una sesión real en la cookie del contexto. La
 * misma `key` en dos contextos es la misma cuenta (dos dispositivos).
 */
export async function signInForTest(page: Page, name = "Ana", key = newTestUserKey()): Promise<string> {
  const origin = new URL(page.url() === "about:blank" ? "http://localhost:4173" : page.url()).origin;
  const response = await page.request.post("/api/auth/test/sign-in", {
    data: { key, name },
    headers: { Origin: origin },
  });
  if (!response.ok()) throw new Error(`test sign-in failed: ${response.status()}`);
  return key;
}

export function newTestUserKey(): string {
  return `e2e-${crypto.randomUUID().slice(0, 12)}`;
}
