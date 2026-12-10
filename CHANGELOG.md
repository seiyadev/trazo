# Changelog

Notable changes to trazo. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [1.1.0] - 2026-12-10

### Added

- **See who is in a live room, Google Docs style.** The room island in the editor bar shows "En vivo" and the others' avatars overlapped (initials on each person's color, dimmer when idle or in another tab, "+N" when there are more). Tap it for the list: you first, who opened the room, each person's state, and "Seguir" to follow their view. Guests get the same island.
- **Cursors match their person.** Each collaborator's cursor and selection on the canvas now use the color of their name and avatar ("Nutria azul" draws in blue).

### Changed

- **The editor bar no longer wraps or gets cut off.** Nothing breaks onto a second line and only the title shortens. From iPad landscape up the bar sits next to the tools, with text when there is room; narrower, it moves to its own row under the tools and spans the width on phones.
- When the browser is online but the server doesn't answer, the sync shows "Servidor no disponible" instead of "Sin conexión".

### Fixed

- **Sync no longer says "Offline" while the network works.** Cloudflare R2 sends its error responses without CORS headers, so the browser saw a rejected image upload as a network failure and the app showed "Sin conexión". A failed upload while online is now a storage error: the status says the boards synced and only some images failed.
- **One image no longer stops the whole sync.** A rejected image stays queued and the pass goes on: other uploads, image downloads, purges and tombstone cleanup still run. The failure is reported at the end of the pass and retried with backoff.

## [1.0.1] - 2026-12-10

### Fixed

- **GitHub sign-in in production.** The OAuth callback lost its query string, so better-auth never found `state` and sent the browser to `/?error=UNKNOWN`. better-auth is now mounted as an Express route instead of a middleware mount.
- **Client IP behind Traefik and Caddy.** better-auth now trusts the same private proxy ranges as Express, so its rate limit counts each client instead of one shared bucket.
- **Dark theme thumbnails keep image colors.** Thumbnails are rendered for both themes. Before, the dark one was a CSS invert of the light PNG, which inverted pictures too. Existing thumbnails re-render once after the update. Restoring a backup re-renders them as well.
- **Image uploads to Cloudflare R2.** Presigned upload URLs no longer carry a checksum of an empty body, which R2 rejected.
- **Per-client rate limits behind Coolify's proxy.** Caddy keeps the `X-Forwarded-For` of proxies on private networks.

### Added

- Docker healthchecks for `web` and `db-backup`. `db-backup` reports unhealthy when the last database dump is too old.

### Changed

- CI runs on Ubuntu 24.04: Playwright can't install its browser dependencies on 26.04 yet.

## [1.0.0] - 2026-12-10

First release.

- Local-first multi-board manager on Excalidraw 0.18.1. Boards, folders, tags, search, trash, import/export and zip backups live in the browser (IndexedDB).
- Installable PWA, touch-first, with stylus support (Apple Pencil, S Pen): fingers navigate in pen mode, hover preview of the stroke width.
- Optional account (GitHub with an allowlist, passkeys) with device sync, weekly server backups, read-only links and live rooms with guests.
- Production stack with Docker Compose: Caddy, the NestJS API, Postgres, S3-compatible storage and daily database dumps.

[1.1.0]: https://github.com/seiyadev/trazo/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/seiyadev/trazo/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/seiyadev/trazo/releases/tag/v1.0.0
