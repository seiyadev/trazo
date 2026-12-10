import { expect, test } from "@playwright/test";

import { compose, composeResult } from "./compose.ts";

// Comprueban el stack de producción (Caddy + API) tal como corre en Docker: lo que antes
// garantizaba vercel.json ahora vive en apps/web/Caddyfile.

const SECURITY_HEADERS = {
  "x-robots-tag": "noindex, nofollow",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "strict-transport-security": "max-age=31536000",
};

test("the API answers its health check through Caddy", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.ok()).toBe(true);
  expect(await response.json()).toMatchObject({ status: "ok", version: expect.any(String) });
});

test("unknown API routes get a JSON 404 from the API, not the app", async ({ request }) => {
  const response = await request.get("/api/does-not-exist");
  expect(response.status()).toBe(404);
  expect(response.headers()["content-type"]).toMatch(/application\/json/);
});

test("the app shell revalidates and carries the security headers", async ({ request }) => {
  for (const path of ["/", "/b/unknown-board", "/sw.js", "/manifest.webmanifest"]) {
    const response = await request.get(path);
    expect(response.ok(), path).toBe(true);
    expect(response.headers(), path).toMatchObject({ ...SECURITY_HEADERS, "cache-control": "no-cache" });
  }
});

test("hashed assets are cached forever", async ({ request }) => {
  const html = await (await request.get("/")).text();
  const asset = html.match(/\/assets\/[^"]+\.js/)?.[0];
  expect(asset).toBeDefined();
  const response = await request.get(asset!);
  expect(response.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
});

test("the service worker lets navigations to the API reach the server", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  // Sin la denylist, el SW respondería con index.html (como el callback de OAuth).
  await page.goto("/api/health");
  await expect(page.locator("body")).toContainText('"status":"ok"');
});

/** Peticiones por minuto e IP a las rutas públicas (`PUBLIC_PER_MINUTE` en share.controller.ts). */
const PUBLIC_PER_MINUTE = 120;

test("Caddy passes the client IP on: each visitor has its own rate limit", async ({ request }) => {
  // Como Traefik en el VPS, el salto de delante (aquí la red de Docker) manda la IP del cliente.
  const octet = () => 1 + Math.floor(Math.random() * 250);
  const [busy, calm] = [`203.0.113.${octet()}`, `198.51.100.${octet()}`];
  const status = (ip: string) =>
    request.get("/api/public/shares/unknown-share", { headers: { "x-share-token": "nope", "x-forwarded-for": ip } }).then((response) => response.status());

  const burst = await Promise.all(Array.from({ length: PUBLIC_PER_MINUTE + 1 }, () => status(busy)));
  expect(burst).toContain(429);
  expect(await status(calm)).toBe(404);
});

test("the session endpoint answers 401 as JSON without a cookie", async ({ request }) => {
  const response = await request.get("/api/me");
  expect(response.status()).toBe(401);
  expect(await response.json()).toEqual({ code: "unauthorized" });
});

test("better-auth is mounted behind Caddy", async ({ request }) => {
  const response = await request.get("/api/auth/get-session");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toMatch(/application\/json/);
});

test("a cancelled GitHub sign-in comes back to the app's error URL through Caddy", async ({ request, baseURL }) => {
  const start = await request.post("/api/auth/sign-in/social", {
    headers: { Origin: new URL(baseURL!).origin },
    data: { provider: "github", callbackURL: "/", errorCallbackURL: "/?auth=failed" },
  });
  expect(start.ok()).toBe(true);
  const state = new URL((await start.json()).url as string).searchParams.get("state")!;

  // GitHub vuelve con `error` si el usuario cancela. Si el query se perdiera en el camino,
  // better-auth no hallaría `state` y mandaría a su página de error genérica.
  const back = await request.get("/api/auth/callback/github", {
    params: { error: "access_denied", state },
    maxRedirects: 0,
  });
  expect(back.status()).toBe(302);
  const location = new URL(back.headers().location!, baseURL);
  expect(location.pathname).toBe("/");
  expect(location.searchParams.get("auth")).toBe("failed");
  expect(location.searchParams.get("error")).toBe("access_denied");
});

test("state-changing API requests from another origin are refused", async ({ request }) => {
  const response = await request.post("/api/me", { headers: { Origin: "https://evil.example" }, data: {} });
  expect(response.status()).toBe(403);
});

test("sync and file endpoints require a session", async ({ request }) => {
  for (const path of ["/api/sync/pull", "/api/files/some-file", "/api/backups"]) {
    const response = await request.get(path);
    expect(response.status()).toBe(401);
    expect(await response.json()).toEqual({ code: "unauthorized" });
  }
});

test("shared board links: the viewer route is the app, the API answers a JSON 404", async ({ request }) => {
  const page = await request.get("/s/some-link");
  expect(page.ok()).toBe(true);
  expect(page.headers()["content-type"]).toMatch(/text\/html/);
  const api = await request.get("/api/public/shares/some-link", { headers: { "x-share-token": "nope" } });
  expect(api.status()).toBe(404);
  expect(await api.json()).toEqual({ code: "not_found" });
});

test("live rooms: the room route is the app and socket.io upgrades through Caddy", async ({ page, request }) => {
  const route = await request.get("/r/some-room");
  expect(route.ok()).toBe(true);
  expect(route.headers()["content-type"]).toMatch(/text\/html/);
  const api = await request.get("/api/public/rooms/some-room/files/some-file", { headers: { "x-room-token": "nope" } });
  expect(api.status()).toBe(404);
  expect(await api.json()).toEqual({ code: "not_found" });

  await page.goto("/");
  // Handshake de socket.io a mano: abre engine.io y pide el espacio del sync sin sesión. Que
  // responda el rechazo de la API prueba que el upgrade pasó por Caddy hasta socket.io.
  const frames = await page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const received: string[] = [];
        const socket = new WebSocket(`${location.origin.replace(/^http/, "ws")}/ws/?EIO=4&transport=websocket`);
        socket.onmessage = (event) => {
          received.push(String(event.data));
          if (received.length === 1) return socket.send("40/sync,");
          socket.close();
          resolve(received);
        };
        socket.onclose = () => resolve(received);
      }),
  );
  expect(frames[0]).toMatch(/^0\{"sid":/);
  expect(frames[1]).toBe('44/sync,{"message":"unauthorized"}');
});

test("the local S3 lets the app origin download with signed URLs (CORS)", async ({ request }) => {
  const response = await request.fetch("http://localhost:9000/trazo-files/nothing", {
    method: "OPTIONS",
    headers: { Origin: "http://localhost:8080", "Access-Control-Request-Method": "GET" },
  });
  expect(response.headers()["access-control-allow-origin"]).toBe("http://localhost:8080");
});

/** Corre un subcomando del servicio db-backup dentro del stack. */
function dbBackup(command: string): string {
  return compose(["exec", "-T", "db-backup", "db-backup", command]);
}

test("the database dump lands in S3 and restores into an empty database", () => {
  expect(dbBackup("once")).toMatch(/db-backup: trazo-.*\.sql\.gz/);
  // Las tablas de better-auth, sync y respaldos: un volcado vacío no pasaría de cero.
  const restored = dbBackup("restore-check").match(/\((\d+) tablas\)/);
  expect(Number(restored?.[1])).toBeGreaterThanOrEqual(10);
});

/** Servicios del stack sin estado `healthy` (sin healthcheck cuenta como no sano). */
function unhealthyServices(): string[] {
  const output = compose(["ps", "--format", "json"]).trim();
  // Compose escribe un objeto por línea (versiones recientes) o un arreglo (antiguas).
  const containers: { Service: string; Health: string }[] = output.startsWith("[")
    ? JSON.parse(output)
    : output.split("\n").map((line) => JSON.parse(line));
  return containers.filter((c) => c.Health !== "healthy").map((c) => `${c.Service}: ${c.Health || "sin healthcheck"}`);
}

test("every running service reports healthy (Coolify reads it)", async () => {
  // db-backup se declara sano cuando su primer volcado llega a S3.
  await expect.poll(unhealthyServices, { timeout: 60_000 }).toEqual([]);
});

test("a second API instance refuses to start while the first one runs", () => {
  // Otro proceso en el contenedor de la API: misma imagen, misma configuración y misma base,
  // sin esperar los 30 s de un reinicio. El candado se toma antes de escuchar en el puerto.
  const second = composeResult(["exec", "-T", "-e", "INSTANCE_LOCK_WAIT_SECONDS=1", "api", "node", "dist/main.js"]);
  expect(second.status).toBe(1);
  expect(`${second.stderr}${second.stdout}`).toMatch(/una sola instancia/);
});
