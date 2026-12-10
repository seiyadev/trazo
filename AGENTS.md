# Trazo

Personal multi-board manager on top of upstream Excalidraw. The name is always lowercase: **trazo**. Vite + React SPA, local-first: **data lives in the browser** (IndexedDB via Dexie) and works without an account. Installable as a PWA. Touch-first, with stylus support on the web (Apple Pencil on iPad, S Pen on Android): see **Pen**.

An optional account adds the server (NestJS API, Postgres, S3/R2): sign-in with GitHub or passkeys (allowlist only), device sync, weekly server backups, read-only links and live rooms with guests. Production will be a VPS running `compose.yml` at `https://trazo.seiyadev.com` (the deploy is the next plan); until that cutover, Vercel keeps serving the last build with automatic deploys off.

## Layout

pnpm workspace. Paths in **Map**, **Hard rules** and `DESIGN.md` are relative to `apps/web` unless they say otherwise.

| Path | What |
|---|---|
| `apps/web` | The SPA (`@trazo/web`), its `Dockerfile` and `Caddyfile` (static files + `/api`, `/ws` proxy + headers) |
| `apps/api` | NestJS 12 API (`@trazo/api`, ESM), served under `/api` |
| `packages/shared` | `@trazo/shared`: zod schemas and pure logic shared by web and API (sync merge and DTOs, backup zip format). The `source` export condition points at `src/` (Vite, Vitest, typecheck); Node runs `dist/` (`pnpm --filter @trazo/shared build`) |
| `compose.yml` / `compose.local.yml` | Production stack (`web`, `api`, `postgres`) / local override (ports on `127.0.0.1`, RustFS as S3 in place of R2, `s3-init` buckets + CORS) |
| `infra/` | `s3-init.sh` (local buckets + CORS) and `db-backup/` (daily `pg_dump` to S3, keep 14; `db-backup once` / `restore-check` / `health`: healthy while the last dump is at most a day old, plus an hour) |

## Commands

Run from the repo root.

| Command | What |
|---|---|
| `pnpm dev` | Starts Postgres + S3 in Docker (`stack:deps`), builds `@trazo/shared`, then runs shared (watch), API (`nest start --watch`, `:3000`, reads the root `.env`) and web (`pnpm fonts` + Vite on `http://localhost:8080`, proxying `/api` and `/ws`) |
| `pnpm stack:up` / `stack:down` / `stack:logs` | Builds and runs the production images with the local override: app on `http://localhost:8080`, Postgres on `127.0.0.1:5433`, S3 on `127.0.0.1:9000`. Needs `.env` (copy `.env.example`; the only env file, shared with `pnpm dev`). Stop `pnpm dev` before `stack:up` and the other way round: both use `:8080` and the same Postgres, and only one API may run against it (hard rule 12) |
| `pnpm fonts` | Copies Excalidraw fonts to `apps/web/public/fonts` and downloads Chillax / General Sans from Fontshare to `apps/web/public/brand-fonts` (gitignored: the licence forbids redistributing them) |
| `pnpm build` | All packages. Web: fonts (fails without the brand fonts) + `tsc -b` + `vite build` |
| `pnpm brand` | Copies the brand kit from `trazo-logo` next to the repo (or `BRAND_DIR`, relative to the repo root): `tokens.css` → `src/styles/brand-tokens.css`, icons and `og.png` → `public/`. Commit the output |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` | Every package: `tsc`, ESLint, Vitest (web with `fake-indexeddb`, API with SWC for decorators) |
| `pnpm e2e` | Playwright on the web production build (`vite preview`): Chromium, WebKit, "iPad Pro 11" (touch). First time: `pnpm --filter @trazo/web exec playwright install chromium webkit` |
| `pnpm e2e:stack` | Playwright against the running stack (`pnpm stack:up`): Caddy headers, SPA fallback, API and `/ws` through the proxy, service worker denylist, database dump and restore drill, a second API refused. Signed-in flows (sync with images through S3, rooms, shares, server backups) write a session row into the stack's Postgres and set the signed cookie (`e2e-stack/stack-auth.ts`): the production image has no test sign-in |

## Working rules

- **Ask, don't guess.** Any ambiguity, bug or problem that needs supervision: stop and ask before acting.
- **All code goes through tests.** Every change ships with tests that cover it (Vitest for logic, Playwright for UI). A change is done only when `pnpm typecheck && pnpm lint && pnpm test` pass (plus `pnpm e2e` for UI changes, and `pnpm stack:up && pnpm e2e:stack` for changes to Docker, Caddy, compose or the API surface).
- **Comments in Spanish:** clean, clear and concise. They explain *why*, not *what*. Identifiers stay English.
- **No AI attribution in git.** Commits and pull requests never carry `Co-Authored-By`, `Claude-Session` or any other trailer or credit for Claude or another AI tool.
- **Clean code:** small single-purpose functions, intention-revealing names, named constants instead of magic numbers, early returns, no dead or commented-out code, pure logic separated from React/DOM so it is testable in Node.

## Hard rules

1. **Excalidraw is pinned to exactly `0.18.1`.** Never add `^`. Upgrades are a deliberate task (the next release renames APIs: `excalidrawAPI` → `onExcalidrawAPI`, `exportTo*` → `exportScene`, `scrollToContent` → `setViewport`).
2. **Only `src/lib/excalidraw/adapter.ts` imports `@excalidraw/excalidraw`** (types: `src/lib/excalidraw/types.ts`). ESLint enforces it. The dashboard loads the adapter with dynamic `import()` so Excalidraw (~320 KB gz) stays out of the dashboard bundle.
3. **The origin is the database.** Browser storage is per origin: never change the production URL. `localhost` data is throwaway dev data (both local modes share `http://localhost:8080`).
4. **Schema changes** add `db.version(n + 1)` with an `upgrade()` in `src/lib/db/schema.ts`; never edit a shipped version.
5. **Images are raw bytes (`ArrayBuffer`) in `files`, never base64 inside scenes, never Blobs** (WebKit can't store Blobs in IndexedDB in Private Browsing / Playwright contexts). Scenes store only non-deleted elements plus `fileIds`; deleted elements live in `tombstones` (for sync), never in the scene.
6. **Design:** tokens and wrappers per `DESIGN.md` (trazo brand DS). No hex in components, no `dark:` variant, no default Tailwind palette. Never edit `src/styles/brand-tokens.css` by hand (`pnpm brand`).
7. **Touch-first:** hit areas ≥ 44px, no hover-only actions, layouts from 320px wide, no text inputs over the canvas (iPad Scribble).
8. **UI copy lives in `src/i18n/messages`** (`es-MX.ts` is the source of the `Messages` type, `en-US.ts` must match). Components use `useT()`, other modules `getMessages()`; ESLint rejects JSX text and literal `aria-label`/`title`/`placeholder`/`alt`. `src/lib` has no UI copy: it throws `AppError` codes that the UI translates with `errorMessage()`. Code comments are Spanish; identifiers and docs (`AGENTS.md`, `DESIGN.md`) are English.
9. **Synced writes go through the repositories.** Each one stamps HLC clocks and writes the `outbox` in the same Dexie transaction (`syncTables()`); scene writes merge (`mergeElementsIntoScene`), never `put`. Writing `db.boards`/`db.scenes`/`db.folders`/`db.tags`/library directly skips sync.
10. **Postgres migrations are append-only**, like Dexie versions: change `apps/api/src/db/schema/*`, generate, commit the new `drizzle/` file; never edit a shipped one.
11. **The server only answers for the session user.** Protected endpoints use `SessionGuard` and scope every query by the user's id; public endpoints (shares, rooms) resolve the owner from an HMAC-derived link token first and only reach that board's data.
12. **One API instance.** Live rooms are held in memory: two API processes would split rooms. The API enforces it at boot with a Postgres advisory lock (`apps/api/src/db/instance-lock.ts`; it waits `INSTANCE_LOCK_WAIT_SECONDS`, default 30, then exits). Scaling out needs a shared room store first.

## Map

- `src/i18n/*` — locales (auto by `navigator.languages`: `es*` → es-MX, else en-US; override in Ajustes → Idioma, `trazo:lang`), typed catalogs, plurals, `errorMessage`.
- `src/lib/errors.ts` — `AppError` codes for expected failures (including `network/*`, `server/*`, `auth/*` from the API).
- `src/lib/api/client.ts` — same-origin `apiFetch` (cookie session, zod-validated responses, failures as `AppError`).
- `src/lib/db/close-guard.ts` — flushes registered writers (the editor's SaveController) before another tab's schema upgrade closes the database.
- `src/lib/db/*` — Dexie schema and repositories (boards, scenes, files, thumbnails, folders, tags, meta).
- `src/lib/excalidraw/adapter.ts` — the only runtime import of Excalidraw (restore, hash, thumbnails, import/export).
- `src/lib/excalidraw/scene-utils.ts` — pure helpers (persisted appState, viewport, dataURL ↔ bytes).
- `src/lib/excalidraw/color-matrix.ts` (pure) + `dark-thumbnail.ts` — the dark thumbnail variant: images pre-inverted and the whole canvas darkened on pixels, as the editor paints it.
- `src/lib/excalidraw/save-controller.ts` — debounced autosave (300 ms), flush on hide/unload/route change, thumbnails; passes Excalidraw's deleted elements so they become tombstones.
- `src/lib/sync/*` — device sync: `local-writes` (HLC stamps, outbox), `scene-merge` (pure), `records` (local ↔ protocol), `push` / `pull` / `files` / `engine` (one pass), `runner` (leader Web Lock `trazo:sync-leader`, triggers, retries), `channel` (BroadcastChannel `trazo:sync`), `state` (first sync, sign-out, wipe, tombstone pruning), `sync-store` (status), `poke` (the leader's socket.io `/sync` connection: pull when the server says the account changed).
- `src/lib/excalidraw/board-lock.ts` — one editing tab per board (Web Locks + BroadcastChannel handoff).
- `src/lib/excalidraw/commands.ts` — tool/pen-mode commands (future native Pencil bridge).
- `src/lib/pen/*` — pure pen logic: viewport math, finger gestures, input policy, `PenInputController`, pen flags, hover preview geometry.
- `src/lib/backup/*` — zip backup / restore from Dexie; the zip format, `.excalidraw` serialization and file names live in `@trazo/shared` (the server writes the same zip).
- `src/lib/api/backups.ts` — server copies (list, make one now, download URL). `src/lib/api/shares.ts` — read-only links (owner calls; public read with `X-Share-Token` and ETag; image URLs).
- `src/features/share/*` — `/s/:shareId` viewer (lazy, view mode, polling, "Guardar copia") and `ShareBoardDialog` (editor menu "Compartir solo lectura…"); `once-synced` (create a link once the board reached the server) and `save-copy` (scene → new local board), also used by rooms.
- `src/lib/room/*` — live room client without React: `socket` (socket.io client on `/ws`, own connection per socket, validated server messages), `room-session` (handshake `auth`, send only changed versions, scene, pointer, presence and viewport throttles, follow, room settings, how the room ended), `scene-tracker` (versions known to the room, chunking), `collaborators` (peers and their presence → Excalidraw collaborators), `members` (who is in the room for the bar: initials, avatar stack, colors), `cursor-color` (an Excalidraw id whose hash lands on the person's color), `room-files` (fetch/upload images; final rejections are not retried), `guest-images` (which images a guest may share), `idle` (active / idle / away), `throttle`, `identity` (guest name and color). `src/lib/api/rooms.ts` — owner calls and room image endpoints.
- `src/features/room/*` — `/r/:roomId` guest page (lazy), `useLiveRoom` (room ↔ Excalidraw: reconcile, collaborators, presence, follow mode, images; the owner uploads with its own files API, a guest with the room token and only when allowed), `useOwnerRoom` (the editor joins its board's active room), `LiveRoomDialog` (editor menu "Sala en vivo…": link, guest images switch, close), `RoomPresence` + `MemberAvatar` (the room island in the bar: "En vivo", overlapped avatars, the list with "Seguir").
- `src/features/dashboard/*` — grid, sidebar (views, folders, tags), search, import/export, trash, self-healing thumbnails, grid focus management.
- `src/features/editor/*` — `/b/:boardId` route (lazy): Excalidraw mount, menu, top bar (`EditorTopBar`; `rail-layout` + `use-rail-layout` place it next to the toolbar or in its own `RailRow`), title, save status, viewport lock, pen input (`use-pen-input.ts`, `pen-events.ts`, `pen-hover.ts`).
- `src/features/settings/*` — theme, language, pen settings, storage persistence, backup (+ server copies when signed in), about (+ pending update).
- `src/features/account/*` — account state (`GET /api/me` on start, focus and `online`), lazy better-auth client (GitHub, passkeys, sessions, sign out), Ajustes → Cuenta (with sync status and "Sincronizar ahora"), sidebar account row, failed-sign-in notice, `use-device-sync` (starts/stops the runner, error toast), `SyncOwnerDialog` (device last synced with another account).
- `src/features/editor/use-remote-changes.ts` — applies `scene-changed` / `library-changed` / `board-purged` to the open editor.
- `src/app/UpdatePrompt.tsx` — service worker registration; updates wait for the user ("Recargar"). `update-store.ts` keeps the update reachable from Ajustes; `return-store.ts` remembers the dashboard view and the opened board.
- `src/components/ui/*` — Radix wrappers (plus `Field`, `RadioGroup`, `SkipLink`). `src/components/brand/logo.tsx` — inline, theme-aware logo.

## Pen

There is no stylus plugin for the web: the Pointer Events API is the interface, and Excalidraw 0.18.1 already reads it (pressure, eraser button 5, barrel button 2, auto pen mode on the first pen touch). Trazo adds, in the web layer only (no patch, no fork):

- **Fingers navigate in pen mode.** One finger pans (setting `oneFingerPan`), two pinch-zoom around their midpoint; fingers never draw or select, and a resting palm cannot cut a stroke.
- **`penDetected` persists**, so pen mode turned off by hand stays off.
- **Hover preview** of the stroke width (setting `penHoverPreview`).
- **Settings** in Ajustes → Lápiz and in the editor menu ("Ajustes del lápiz…").

**Native only (future phase):** Apple Pencil double-tap/squeeze (`UIPencilInteraction`), Pencil Pro barrel roll, the S Pen side button (Chrome reports it as a plain left button) and Air Actions. A native shell would call `commands.ts`; WKWebView is reported capped at 60 fps.

**Deferred:** 240 Hz Pencil samples via `getCoalescedEvents` (#11496); measure on device first.

**Data risk:** Safari evicts site data after 7 days without a visit; on iPad use the installed PWA and keep backups.

## PWA

- `vite-plugin-pwa` (`registerType: "prompt"`). Precache ≈ 6 MB: app, editor, Mermaid chunks, es-ES/en Excalidraw locales, Latin fonts, brand fonts. Runtime cache-first for the rest (other locales, CJK fonts, the 1.8 MB font-subsetting chunk).
- Icons, favicon and `og.png` come from the brand kit (`pnpm brand`, committed output); never edit them by hand.
- `apps/web/Caddyfile`: SPA fallback, `no-cache` for everything but the hashed `/assets` and `/fonts` (immutable), `noindex`, `nosniff`, `no-referrer`, HSTS (ignored over http). It keeps the `X-Forwarded-For` of proxies on private networks (Traefik in front on the VPS), so the API rate-limits per client and not per proxy.
- The navigation fallback denies `/api` and `/ws` (`src/lib/server-paths.ts`): otherwise the service worker would answer the OAuth callback with `index.html`.

## API

Paths relative to `apps/api`. NestJS 12, ESM (`.js` in relative imports), Express 5.

- `src/config/env.ts` — the only reader of `process.env` (zod). Production refuses to boot without GitHub credentials, the allowlist, a 32+ char `BETTER_AUTH_SECRET`, or with `E2E_TEST_AUTH` / PGlite.
- `src/db/*` — Drizzle schema (`schema/`), `openDatabase` (postgres or `pglite:`), migrations on boot under a Postgres advisory lock, `instance-lock` (one API per database, held for the process lifetime).
- `src/auth/*` — better-auth (`auth.ts`) mounted at `/api/auth/*` before the JSON parser; allowlist gate (`provisioning.ts`); `SessionGuard` + `@CurrentUser()`; e2e-only sign-in plugin.
- `src/http/*` — `{ code }` error filter, Origin check on state-changing `/api` requests, JSON body limit, `ZodValidationPipe` (schemas from `@trazo/shared`), `trusted-proxies` (the private ranges Express and better-auth trust in `X-Forwarded-For`: behind Traefik and Caddy it reads "client, traefik").
- `src/sync/*` — `POST /api/sync/push`, `GET /api/sync/pull` (per-user `rev` and `epoch`), DTO ↔ row mapping, `SyncEvents` (in-process "this user's data changed"), hourly maintenance (trash expiry, file GC, due backups).
- `src/files/*` — presigned upload, commit, `GET /api/files/:id` → 302; guest uploads through a room (quota per room, owner takeover of guest bytes, 24 h GC for unused guest files). `src/storage/*` — one store per bucket (`createStorages`): `S3Storage` (RustFS/R2) or `MemoryStorage` (`S3_ENDPOINT` empty or `memory`; tests and e2e).
- `src/backups/*` — weekly per-user zip into the backups bucket (keep 8), `GET /api/backups`, `POST /api/backups`, `GET /api/backups/:id/download` → 302.
- `src/links/*` — link ids and HMAC-derived tokens (shares and rooms). `src/share/*` — read-only links: owner `GET/POST /api/shares`, `DELETE /api/shares/:id`; public `GET /api/public/shares/:id` (+ `/files/:fileId` → `{ url }`).
- `src/rooms/*` — live rooms over socket.io (`@nestjs/platform-socket.io`, path `/ws`): `socket-io.adapter` (websocket only, Origin check, 1 MB messages), `rooms.gateway` (namespace `/rooms`: token in the handshake `auth`, owner by cookie, event validation, rate limit, flush on shutdown), `sync.gateway` (namespace `/sync`: session only, one socket.io room per account, `poke`), `room-hub` (rooms in memory, debounced persistence under the owner's rev, pushes merged in, settings pushed live, close on revoke/purge), `live-room` (pure state: members, presence, follow links, viewport relay to followers), `rooms.controller` (owner `GET/POST /api/rooms`, `PATCH`/`DELETE /api/rooms/:id`; public room images with `X-Room-Token`, uploads only when the owner allows them).
- **Postgres schema changes:** edit `src/db/schema/*`, run `pnpm --filter @trazo/api db:generate`, commit the new file in `drizzle/` (hard rule 10).

## Gotchas

- `resetScene()` does not clear Excalidraw's image cache: switching boards remounts `<Excalidraw key={boardId}>`.
- In 0.18.1 the old imperative API is not nulled on unmount: guard async callbacks with a mount token.
- `penMode`/`penDetected` are per device: stored in `meta.settings`, injected via `initialData.appState`. `restore()` drops `penDetected` when pen mode is off, and Excalidraw restores twice on mount: `BoardEditor` puts it back in `onChange` (`reconcilePenFlags`).
- Pen input listens on `window` in the capture phase, before React and Excalidraw. Swallowing uses `stopImmediatePropagation` (Excalidraw adds its own window capture listener while editing text). `touchmove` is never intercepted: Excalidraw needs it to block iOS page zoom.
- Synthetic pen events in e2e use `pointerId: 1`: Excalidraw calls `setPointerCapture`, which throws for unknown pointer ids.
- IndexedDB cannot index booleans/null: favorites and trash use nullable timestamps; filters run in memory.
- Thumbnails are stored per theme (`data` light, `darkData` dark). A CSS invert over the light PNG would invert images too, WebKit's canvas ignores `ctx.filter`, and Excalidraw 0.18.1's dark PNG export inverts images: the dark variant is filtered on pixels (`color-matrix.ts`). Backups carry only the light one, so a restore re-renders thumbnails.
- Excalidraw freezes around 1000+ freehand strokes (#5788): the UI warns at `FREEDRAW_WARN_THRESHOLD`.
- Excalidraw has no es-MX/en-US and silently falls back to English: pass `EXCALIDRAW_LANG[locale]`. It also writes its own code to `<html lang>`; `BoardEditor` restores the app's on unmount.
- Excalidraw listens for shortcuts on `document`: modal wrappers stop keydown propagation (`containKeyboard`), or keys typed in a dialog would edit the canvas behind it.
- While a Radix dialog or sheet is open, the rest of the page is `aria-hidden`: in e2e, find background elements with CSS locators, not `getByRole`.
- Room deltas must reach `restore()` in canvas order (`useLiveRoom` sorts them): it reassigns invalid fractional indices by bumping versions, which the room would echo back.
- Sync e2e (`e2e/sync.spec.ts`) uses two browser contexts with the same test account (`signInForTest(page, name, key)`); `window.dispatchEvent(new Event("online"))` asks the leader for a pass instead of waiting 30 s.
- An editor subscription must not depend on props that a pull changes (the board row): it would cancel the reconcile that the same pull triggered. Use a ref for handlers.
- `SaveController.flush()` retries a save that failed; the editor shows a persistent error toast with "Reintentar" and blocks navigation (`useBlocker`) while changes are unsaved.
- Excalidraw 0.18.1 never calls the `onUserFollow` prop: subscribe with `api.onUserFollow`. It ignores `Collaborator.color`: cursors and selections are `hsl(|hash(id)| % 37 · 10, 100%, 83%)` of `Collaborator.id`, so `Collaborators` passes an id from `cursorColorId` that lands on the person's color (the socket id stays the map key). Its first render replaces collaborators set right after mount (`useLiveRoom` sets them again when the count differs). Its user list is hidden (`globals.css`): trazo shows its own (`RoomPresence`).
- Excalidraw 0.18.1 decides its phone layout (`excalidraw--mobile`) in a ResizeObserver that does not re-render when its window `resize` handler already stored the new size: the class goes stale until the next render. `useExcalidrawLayoutRefresh` observes the same box afterwards and calls `api.refresh()`.
- Excalidraw compares `UIOptions.tools` by reference: keep one constant object per variant (the guest page switches between two).
- An image's `fileId` is a hash of its bytes: the same picture added twice is one file. Image e2e use different pictures when they need two.
- The AWS SDK signs a CRC32 of an empty body into presigned upload URLs by default; R2 then rejects the browser's bytes (RustFS doesn't check). `S3Storage` and the db-backup `aws-config` compute checksums only when an operation requires them.
- R2 sends its error responses (400, 401, 403) without CORS headers: in the browser a rejected presigned PUT is a `TypeError`, like a network failure. `putSignedObject` (`src/lib/api/signed-upload.ts`) reports it as `storage/upload-failed` while online. To read R2's real answer (e.g. revoked keys give 401 `Unauthorized`), presign and PUT from the API container.
- The API restarts and migrates on boot under `pnpm dev`'s watch mode, so a new Drizzle migration reaches the local Postgres as soon as it is generated.
- better-auth is mounted with `app.all`, never `app.use`: under a mount, Express moves the path into `req.baseUrl` and better-call rebuilds the URL without the query, so the OAuth callback loses `state` ("State not found", `/?error=UNKNOWN`).
