# Trazo

Personal multi-board manager on top of upstream Excalidraw. Vite + React SPA, **data stays in the browser** (IndexedDB via Dexie), no server, no login. Served statically from `https://trazo.seiyadev.com` (Vercel) and installable as a PWA. iPad + Apple Pencil is a future phase; the app is built touch-first from day one.

Plan of record: `~/.claude/plans/vamos-a-planear-una-federated-tarjan.md`.

## Commands

| Command | What |
|---|---|
| `pnpm dev` | Copies Excalidraw fonts to `public/fonts`, starts Vite |
| `pnpm build` | Fonts + `tsc -b` + `vite build` |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` | `tsc -b`, ESLint, Vitest (`fake-indexeddb`) |
| `pnpm e2e` | Playwright on the production build: Chromium, WebKit, "iPad Pro 11" (touch). First time: `pnpm exec playwright install chromium webkit` |
| `pnpm icons` | Regenerate PWA icons from `public/favicon.svg` |

Before finishing a change: `pnpm typecheck && pnpm lint && pnpm test` (and `pnpm e2e` for UI changes).

## Hard rules

1. **Excalidraw is pinned to exactly `0.18.1`.** Never add `^`. Upgrades are a deliberate task (the next release renames APIs: `excalidrawAPI` → `onExcalidrawAPI`, `exportTo*` → `exportScene`, `scrollToContent` → `setViewport`).
2. **Only `src/lib/excalidraw/adapter.ts` imports `@excalidraw/excalidraw`** (types: `src/lib/excalidraw/types.ts`). ESLint enforces it. The dashboard loads the adapter with dynamic `import()` so Excalidraw (~320 KB gz) stays out of the dashboard bundle.
3. **The origin is the database.** Browser storage is per origin: never change the production URL. `localhost` data is throwaway dev data.
4. **Schema changes** add `db.version(n + 1)` with an `upgrade()` in `src/lib/db/schema.ts`; never edit a shipped version.
5. **Images are raw bytes (`ArrayBuffer`) in `files`, never base64 inside scenes, never Blobs** (WebKit can't store Blobs in IndexedDB in Private Browsing / Playwright contexts). Scenes store only non-deleted elements plus `fileIds`.
6. **Design:** tokens and wrappers per `DESIGN.md` (seiyadev DS). No hex in components, no `dark:` variant, no default Tailwind palette.
7. **Touch-first:** hit areas ≥ 44px, no hover-only actions, layouts from 320px wide, no text inputs over the canvas (iPad Scribble).
8. **UI copy is Spanish.** Code, comments and docs are English.

## Map

- `src/lib/db/*` — Dexie schema and repositories (boards, scenes, files, thumbnails, folders, tags, meta).
- `src/lib/excalidraw/adapter.ts` — the only runtime import of Excalidraw (restore, hash, thumbnails, import/export).
- `src/lib/excalidraw/scene-utils.ts` — pure helpers (persisted appState, viewport, dataURL ↔ bytes).
- `src/lib/excalidraw/save-controller.ts` — debounced autosave (300 ms), flush on hide/unload/route change, thumbnails.
- `src/lib/excalidraw/board-lock.ts` — one editing tab per board (Web Locks + BroadcastChannel handoff).
- `src/lib/excalidraw/commands.ts` — tool/pen-mode commands (future native Pencil bridge).
- `src/lib/backup/*` — zip backup / restore (fflate), `.excalidraw` serialization (pure, tested in Node).
- `src/features/dashboard/*` — grid, sidebar (views, folders, tags), search, import/export, trash, self-healing thumbnails.
- `src/features/editor/*` — `/b/:boardId` route (lazy): Excalidraw mount, menu, title, save status, viewport lock.
- `src/features/settings/*` — theme, storage persistence, backup, about.
- `src/app/UpdatePrompt.tsx` — service worker registration; updates wait for the user ("Recargar").
- `src/components/ui/*` — Radix wrappers copied from Rinlua.

## PWA

- `vite-plugin-pwa` (`registerType: "prompt"`). Precache ≈ 6 MB: app, editor, Mermaid chunks, es-ES/en locales, Latin fonts. Runtime cache-first for the rest (other locales, CJK fonts, the 1.8 MB font-subsetting chunk).
- Icons: `pnpm icons` regenerates `public/*.png` from `public/favicon.svg` (committed output).
- `vercel.json`: SPA rewrite, `no-cache` for `index.html`/`sw.js`/manifest, immutable `/assets` and `/fonts`, `noindex`.

## Gotchas

- `resetScene()` does not clear Excalidraw's image cache: switching boards remounts `<Excalidraw key={boardId}>`.
- In 0.18.1 the old imperative API is not nulled on unmount: guard async callbacks with a mount token.
- `penMode`/`penDetected` are per device: stored in `meta.settings`, injected via `initialData.appState`.
- IndexedDB cannot index booleans/null: favorites and trash use nullable timestamps; filters run in memory.
- Excalidraw freezes around 1000+ freehand strokes (#5788): the UI warns at `FREEDRAW_WARN_THRESHOLD`.
