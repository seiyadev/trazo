import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { signInForTest } from "./auth.ts";

async function openSettings(page: Page) {
  await page.getByTestId("account-row").click();
  const dialog = page.getByRole("dialog", { name: "Ajustes" });
  await expect(dialog).toBeVisible();
  return dialog;
}

test("works without an account and offers to sign in", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("account-row")).toHaveText("Sin cuenta");
  const dialog = await openSettings(page);
  await expect(dialog.getByRole("button", { name: "Entrar con GitHub" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Entrar con passkey" })).toBeVisible();
});

test("shows the account once signed in and signs out", async ({ page }) => {
  await page.goto("/");
  await signInForTest(page, "Ana Prueba");
  await page.reload();
  await expect(page.getByTestId("account-row")).toContainText("Ana Prueba");
  await expect(page.getByTestId("account-row").getByTestId("sync-status")).toHaveText("Sincronizado");

  const dialog = await openSettings(page);
  await expect(dialog.getByTestId("account-name")).toHaveText("Sesión iniciada como Ana Prueba");
  await expect(dialog.getByText("Aún no tienes passkeys.")).toBeVisible();
  await dialog.getByRole("button", { name: "Cerrar sesión", exact: true }).click();
  await expect(page.getByText("Sesión cerrada. Tus tableros siguen en este dispositivo.", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Entrar con GitHub" })).toBeVisible();
  await expect(page.locator('[data-testid="account-row"]')).toHaveText("Sin cuenta");
});

test("sends GitHub sign-in to GitHub with the app callback", async ({ page }) => {
  await page.route("https://github.com/**", (route) => route.fulfill({ status: 200, body: "github" }));
  await page.goto("/");
  const dialog = await openSettings(page);
  await dialog.getByRole("button", { name: "Entrar con GitHub" }).click();
  await page.waitForURL(/^https:\/\/github\.com\/login\/oauth\/authorize/);
  const url = new URL(page.url());
  expect(url.searchParams.get("client_id")).toBe("e2e-client-id");
  expect(url.searchParams.get("redirect_uri")).toBe("http://localhost:4173/api/auth/callback/github");
});

test("explains a rejected GitHub account after the redirect back", async ({ page }) => {
  await page.goto("/?auth=failed&error=not_allowed");
  await expect(page.getByText("Esta cuenta de GitHub no tiene acceso a trazo.", { exact: true })).toBeVisible();
  await expect(page).toHaveURL("/");
});

test("the API callback is not answered by the app shell", async ({ page }) => {
  const response = await page.request.get("/api/auth/callback/github?code=x&state=y", { maxRedirects: 0 });
  expect(response.headers()["content-type"] ?? "").not.toContain("text/html");
});

test("account section has no accessibility violations (dark and light)", async ({ page }) => {
  await page.goto("/");
  await signInForTest(page);
  for (const theme of ["dark", "light"]) {
    await page.evaluate((value) => localStorage.setItem("trazo:theme", value), theme);
    await page.reload();
    const dialog = await openSettings(page);
    await expect(dialog.getByTestId("account-name")).toBeVisible();
    await expect(dialog.getByText("Aún no tienes passkeys.")).toBeVisible();
    await dialog.evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((a) => a.finished)));
    const results = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
    expect(results.violations, `${theme}: ${results.violations.map((v) => v.id).join(", ")}`).toEqual([]);
  }
});

test.describe("passkeys", () => {
  // El autenticador virtual de WebAuthn es una API de CDP: solo existe en Chromium.
  test.skip(({ browserName }) => browserName !== "chromium", "virtual authenticator is Chromium-only");

  test("adds a passkey and signs in with it", async ({ page, context }) => {
    const cdp = await context.newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });

    await page.goto("/");
    await signInForTest(page, "Pasky");
    await page.reload();
    const dialog = await openSettings(page);
    await dialog.getByRole("button", { name: "Agregar passkey" }).click();
    await expect(page.getByText("Passkey agregada", { exact: true })).toBeVisible();
    await expect(dialog.getByTestId("passkey-list").getByRole("listitem")).toHaveCount(1);

    await dialog.getByRole("button", { name: "Cerrar sesión", exact: true }).click();
    await dialog.getByRole("button", { name: "Entrar con passkey" }).click();
    await expect(dialog.getByTestId("account-name")).toHaveText("Sesión iniciada como Pasky");
  });
});
