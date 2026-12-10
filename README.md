<p align="center">
  <img src="apps/web/public/og.png" alt="trazo" width="720">
</p>

<p align="center">
  <strong>Your Excalidraw boards, organized and kept on your device.</strong><br>
  Works offline with no account. Sign in to sync your devices and draw with others in real time.
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="#self-hosting">Self-hosting</a>
</p>

---

trazo is a personal board manager built on top of upstream [Excalidraw](https://github.com/excalidraw/excalidraw). Every board lives in your browser, so it opens instantly and keeps working without a network. An optional account adds a small server for sync, backups, read-only links and live rooms. It is a touch-first PWA, made for drawing with a stylus on a tablet as much as with a mouse.

## Features

**Boards**
- Unlimited boards with autosave, folders, tags, favorites, search and a trash
- Import and export `.excalidraw`, PNG and SVG; full backup and restore as a `.zip`
- Thumbnails, keyboard navigation, light and dark themes, Spanish and English

**Pen and touch**
- Apple Pencil and S Pen through the Pointer Events API: pressure, eraser and barrel buttons
- Pen mode where fingers only navigate: one finger pans, two fingers pinch-zoom, a resting palm never draws
- A hover preview of the stroke width, and 44 px touch targets everywhere

**Local first**
- Data lives in IndexedDB; nothing leaves the device without an account
- Installable PWA that works offline and updates when you choose

**With an account (optional)**
- **Device sync:** per-field merge with hybrid logical clocks, so offline edits on two devices both survive
- **Server backups:** a weekly zip of everything (the last 8 kept), plus "make a copy now"
- **Read-only links:** share a board that stays up to date as you edit, and revoke the link at any time
- **Live rooms:** draw together with guests who need no account. Live cursors, shared selections, idle and away states, and follow mode to watch someone's view. Guest image uploads stay off until the owner allows them.

## How it works

```mermaid
flowchart LR
  subgraph Browser
    UI["React + Excalidraw"] --> IDB[("IndexedDB")]
  end
  UI -- "/api (REST)" --> Caddy
  UI -- "/ws (socket.io)" --> Caddy
  Caddy["Caddy<br/>static files + proxy"] --> API["NestJS API"]
  API --> PG[("Postgres")]
  API --> S3[("S3 / R2<br/>images and backups")]
  UI -. "presigned PUT / GET" .-> S3
```

- **The browser is the source of truth.** Every write goes through a repository that stamps clocks and queues an outbox row in the same IndexedDB transaction. One tab per device leads sync: it pushes, pulls and listens for a socket.io poke when another device changes something.
- **The server only answers for the signed-in user.** Images travel as raw bytes through presigned URLs, never through the API. Read-only links and rooms use tokens derived with an HMAC, so the database stores no secrets.
- **Live rooms are held in memory** by a single API instance, which a Postgres advisory lock enforces at boot. Room edits are saved into the owner's board and reach the owner's other devices through normal sync.

## Tech stack

| | |
|---|---|
| **Web** | React 19, Vite, Excalidraw `0.18.1` (pinned), Dexie, Tailwind, Radix, `vite-plugin-pwa` |
| **API** | NestJS 12 (ESM), Drizzle ORM, better-auth (GitHub and passkeys), socket.io |
| **Data** | Postgres, S3-compatible storage (Cloudflare R2 in production, RustFS locally) |
| **Shared** | `@trazo/shared`: zod schemas and the pure sync and backup logic used by both sides |
| **Tests** | Vitest everywhere, Playwright on Chromium, WebKit and an emulated iPad |
| **Ops** | Docker Compose, Caddy, a daily `pg_dump` to S3 |

## Getting started

You need Node 24, pnpm and Docker.

```bash
pnpm install
cp .env.example .env    # then fill BETTER_AUTH_SECRET (openssl rand -base64 32)
pnpm dev                # http://localhost:8080
```

`pnpm dev` starts Postgres and S3 in Docker, then runs the shared package, the API and the web app in watch mode. The app works without an account. To sign in locally, create a GitHub OAuth app with the callback `http://localhost:8080/api/auth/callback/github`, put its client id and secret in `.env`, and add your numeric GitHub id to `ALLOWED_GITHUB_IDS` (sign-up is closed: only listed accounts get in).

The brand fonts (Chillax and General Sans) are downloaded from Fontshare on the first run. Their licence does not allow redistributing them, so they are not in the repository.

| Command | What it does |
|---|---|
| `pnpm dev` | Local development: Postgres and S3 in Docker, API and web in watch mode |
| `pnpm stack:up` / `stack:down` | The production images on your machine, also on `:8080` (stop `pnpm dev` first) |
| `pnpm typecheck` · `pnpm lint` · `pnpm test` | TypeScript, ESLint and Vitest in every package |
| `pnpm e2e` | Playwright against the production web build |
| `pnpm e2e:stack` | Playwright against the running stack: headers, proxy, sign-in flows, database restore |

## Self-hosting

`compose.yml` is the production stack: `web` (Caddy serving the app and proxying `/api` and `/ws`), `api`, `postgres` and `db-backup`. Images and backups go to any S3-compatible bucket (R2, MinIO, RustFS). Run **one** API container per database: live rooms live in its memory, and a second instance refuses to start. Configuration is one `.env` file; the API validates it at boot and refuses to start in production without GitHub credentials, an allowlist and a strong secret.

Put a proxy that terminates TLS in front of `web` (port 80), such as Coolify's Traefik: `web` trusts `X-Forwarded-For` only from private networks. The files bucket needs CORS for your origin (`GET` and `PUT`, any header), because the browser uploads and downloads images with signed URLs.

> [!WARNING]
> Browser storage belongs to an origin. Pick your final URL before you rely on it: moving trazo to another domain leaves the boards behind, unless you restore a backup there or sync them through an account.

## Project layout

```
apps/web         the SPA, its Dockerfile and Caddyfile
apps/api         the NestJS API and its Drizzle migrations
packages/shared  zod schemas and pure logic shared by both
infra/           S3 bucket setup and the database backup container
```

Contributing rules (tests, comments, design tokens, migrations) are in [AGENTS.md](AGENTS.md), and the design system is in [DESIGN.md](DESIGN.md).

## Good to know

- Safari deletes site data after 7 days without a visit. On iPad, install trazo to the home screen and keep backups, or sign in to sync.
- Excalidraw slows down past about 1000 freehand strokes on one board; trazo warns you before that.

## Credits

Built on [Excalidraw](https://github.com/excalidraw/excalidraw) (MIT). Typefaces: [Chillax](https://www.fontshare.com/fonts/chillax) and [General Sans](https://www.fontshare.com/fonts/general-sans) from the Indian Type Foundry, via Fontshare.

## License

[MIT](LICENSE) © seiyadev. The license covers the code. The trazo name and logo (the brand files in `apps/web/public`) are not licensed for other products: a fork needs its own name and logo.
