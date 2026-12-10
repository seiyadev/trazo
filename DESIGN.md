# trazo Design System (app)

| | |
|---|---|
| **Version** | v2026.12-app |
| **Status** | Stable (Dark) · Stable (Light) |
| **Derived from** | trazo brand DS v2026.12 (`../trazo-logo/DESIGN.md`), itself derived from the seiyadev DS v2026.12 |
| **Implementation** | `src/styles/brand-tokens.css` (brand tokens, generated) · `src/styles/globals.css` (app layer + Tailwind mapping) · `src/components/ui/*` (Radix wrappers) · `src/components/brand/logo.tsx` |
| **Last updated** | 2026-12-09 |

Paths are relative to `apps/web`. This document covers trazo's own UI (dashboard, dialogs, editor chrome). The brand (logo, primitives, type scale) is defined in `trazo-logo` and copied here by `pnpm brand`; this document records how the app consumes it and the few places where the app deliberately differs (**App layer**). The Excalidraw canvas keeps its own UI, themed with the brand violet (see **Excalidraw canvas**).

---

## How to use

Components never use hex values or the default Tailwind palette. Every color, radius, shadow and easing comes from a token, consumed through Tailwind utilities generated from `@theme`.

```tsx
// ✅ Do
<div className="bg-surface-2 text-fg-muted border border-border-default rounded-2xl" />

// ❌ Don't
<div className="bg-[#1e1e2d] text-zinc-400 dark:bg-white" />
```

- The default Tailwind palette is removed (`--color-*: initial`), so `bg-red-500` does not exist.
- Never use the `dark:` variant. Theme differences live **only** in tokens.
- Arbitrary values only for one-off geometry (`w-[272px]`), never for colors.
- The name is always lowercase: **trazo**, also at the start of a sentence. It is defined once as `APP_NAME` (`src/lib/constants.ts`).

### Token layers

| Layer | File | Edited by hand? |
|---|---|---|
| Brand primitives + semantics (`--violet-600`, `--bg-default`, `--accent-default`, `--brand-symbol`, `--elevation-md`, `--radius-3xl`…) | `src/styles/brand-tokens.css` | **No.** `pnpm brand` copies `trazo-logo/tokens/tokens.css` (set `BRAND_DIR` to point elsewhere). |
| App layer (`--app-*`): contrast fixes and app-only colors | `globals.css`, `@layer base` | Yes |
| Tailwind mapping (`--color-bg-default: var(--bg-default)`…) | `globals.css`, `@theme static inline` | Yes |

`tests/brand-tokens.test.ts` checks that every `--color-*` utility points at a variable and that the font and radius values shared with the brand stay identical.

### Theme contract

`data-theme` on `<html>`; the preference lives in `localStorage` (`trazo:theme`) and an inline script in `index.html` applies it before first paint.

| Preference (`trazo:theme`) | `<html>` attribute | Result |
|---|---|---|
| *(missing)* = `auto` | *(none)* | Follows `prefers-color-scheme` |
| `dark` | `data-theme="dark"` | Dark |
| `light` | `data-theme="light"` | Light |

`useTheme` (`src/lib/theme.ts`) writes the key, sets the attribute, passes the resolved theme to Excalidraw and keeps both `<meta name="theme-color">` tags in step with `--bg-default`, so the system bar follows the theme chosen in the app.

### Language contract

All UI copy lives in `src/i18n/messages` (`es-MX.ts` is the source and defines the `Messages` type; `en-US.ts` must match it). Components use `useT()`, non-React modules `getMessages()`. ESLint rejects JSX text and literal `aria-label`/`title`/`placeholder`/`alt` outside `src/i18n`.

| Preference (`trazo:lang`) | Result |
|---|---|
| *(missing)* = `auto` | First supported language in `navigator.languages`: `es*` → `es-MX`, `en*` → `en-US`, anything else → `en-US` |
| `es-MX` / `en-US` | That language |

- The inline script in `index.html` sets `<html lang>` before first paint; the store keeps it updated (WCAG 3.1.1).
- Excalidraw has neither locale and silently falls back to English for unknown codes: `EXCALIDRAW_LANG` maps `es-MX` → `es-ES`, `en-US` → `en`.
- Dates, numbers, plurals, lists and sorting use `Intl` with the active locale (`src/lib/format.ts`, `src/i18n/plural.ts`).
- `src/lib` holds no UI copy: expected failures throw `AppError` codes (`src/lib/errors.ts`) that `errorMessage()` translates. Unknown errors show a generic translated message, never a raw English one.
- Text stored in the database (the default "Untitled" title, the "(copy)" suffix) uses the language active when the board is created; it is not re-translated later.
- Spanish copy is Mexican: *tablero*, *respaldo* (not *backup*), *biblioteca* (not *librería*), *agregar* (not *añadir*).

---

## Fonts

| Family | Utility | Role | Source |
|---|---|---|---|
| **Chillax** 600/700 | `font-display` | Page, dialog and board titles | Fontshare, downloaded by `pnpm fonts` into `public/brand-fonts/` (gitignored: the ITF FFL licence allows self-hosting, not redistribution). `pnpm build` fails without them. |
| **General Sans** 400/500 | `font-body` (default) | Body text, inputs, Excalidraw's `--ui-font` | Same as Chillax |
| **Geist Mono** 400/500 | `font-mono` | Buttons, controls, labels, counters | `@fontsource/geist-mono` |

All are `font-display: swap` and precached by the service worker, so the app works offline.

---

## Color

Primitives (violet, ink, cream, status ramps) and their hex values are documented in the brand DS. Components only use the semantic utilities below.

### Semantic tokens

| Utility | Brand variable | Usage |
|---|---|---|
| `bg-bg-default` / `-elevated` / `-sunken` | `--bg-*` | Page; dialogs, menus; inputs |
| `bg-surface-1` / `-2` / `-3` | `--surface-*` | Cards; placeholders, hover; pressed |
| `text-fg-default` / `-muted` / `-subtle` / `-faint` | `--fg-*` | Text. `fg-faint` < 4.5:1: placeholders and disabled only |
| `bg-accent`, `text-accent-fg` | `--accent-default`, `--fg-on-accent` | Primary buttons |
| `bg-accent-hover` | `--app-accent-hover` | See **App layer** |
| `outline-accent-bright`, `text-accent-strong`, `bg-accent-bg`, `border-accent-border` | `--accent-*` | Focus, accent text, selected backgrounds |
| `fill-brand-symbol` / `-symbol-fold` / `-symbol-overlap` / `fill-brand-wordmark` | `--brand-*` | Logo only |
| `border-border-default` / `-strong` / `-faint` | `--border-*` | Structure |
| `border-border-control` | `--app-border-control` | Form control boundaries |
| `text-error`, `text-warning`, `text-success` (+ `-bg`) | `--app-*` / `--status-*` | Status |
| `text-info`, `bg-info-bg`, `bg-signal` | `--status-*` | Status |

### App layer (differences with the brand)

| Token | Dark | Light | Why |
|---|---|---|---|
| `accent-hover` | violet.700 | violet.600 | The brand hover (violet.500) gives 3.9:1 with light text; the app darkens on hover so buttons keep AA |
| `border-control` | `#707088` | `#7a7a8c` | `border-default` (~1.2:1) makes inputs invisible; controls need ≥ 3:1 (WCAG 1.4.11) |
| `error` | red.400 | `#b91c1c` | Brand light red.600 is 4.4:1 on `error-bg` |
| `warning` | amber.400 | `#b45309` | Brand light amber.600 is 3.1:1 |
| `success` / `success-bg` | `#4ade80` / `#0b2414` | `#15803d` / `#f0fdf4` | No success status in the brand |
| `label-*` | see below | | Tag palette (app-only) |

### Label palette

Tags (global, shared by every board) use one of ten palette keys or a custom hex. Each key has `--color-label-{key}` (fill) and `--color-label-{key}-fg` (text, `ink.950` except `black` in light). Dark uses the 400 step, light the 500 step; all text pairs are ≥ 4.8:1.

| Key | Dark fill | Light fill |
|---|---|---|
| `green` | `#4ade80` | `#22c55e` |
| `yellow` | `#facc15` | `#eab308` |
| `orange` | `#fb923c` | `#f97316` |
| `red` | `#f87171` | `#ef4444` |
| `purple` | `#c084fc` | `#a855f7` |
| `blue` | `#60a5fa` | `#3b82f6` |
| `sky` | `#38bdf8` | `#0ea5e9` |
| `lime` | `#a3e635` | `#84cc16` |
| `pink` | `#f472b6` | `#ec4899` |
| `black` (shown as gray) | ink.400 / fg ink.950 | ink.600 / fg ink.0 |

- **Custom colors:** a lowercase `#rrggbb`, the same fill in both themes (user data: the documented exception to "no hex in components", applied inline by `LabelChip`). Text is `#000` or `#fff`, whichever contrasts more (`readableTextOn`).
- In light mode chips get a 1px inset `--label-ring` so light fills stay visible.
- Color is never the only signal: a named tag always shows its name; color-only chips have an accessible name ("Etiqueta Morado").

---

## Typography

| Utility | Family | Weight | Size / line-height | Tracking | Usage |
|---|---|---|---|---|---|
| `text-heading-lg` | Chillax | 700 | 24 / 1.25 | −0.24px | Page `<h1>`, dialog titles |
| `text-heading` | Chillax | 600 | 18 / 1.35 | 0 | Card titles, empty states |
| `text-body` | General Sans | 400 | 16 / 1.6 | 0 | Body, **every input** (16px prevents iOS zoom) |
| `text-body-sm` | General Sans | 400 | 14 / 1.55 | 0 | Descriptions, menu items, sidebar |
| `text-caption` | General Sans | 400 | 12 / 1.5 | 0 | Field help and errors |
| `text-mono` | Geist Mono | 400 | 13 / 1.5 | 0 | Technical values |
| `text-mono-md` | Geist Mono | 500 | 13 / 1.4 | 0 | Highlighted values |
| `text-control` | Geist Mono | 500 | 12 / 1.5 | 0.5px | Buttons, toggles, skip link |
| `text-label` | Geist Mono | 400 | 11 / 1.4 | 0.44px | Eyebrows (uppercase), counters, dates, chips |

The brand's `display`, `display-md` and `body-lg` are not used: this is an app, not a marketing site. `cn()` knows these sizes (`extendTailwindMerge` in `src/lib/cn.ts`); without that, `cn("text-fg-muted", "text-label")` would drop the color.

---

## Spacing

The 4px grid maps 1:1 onto Tailwind's spacing scale (`p-1` = 4px). Every gap, padding and margin is a multiple of 4px; 2px and 6px only inside dense controls (chips, menu items).

---

## Border radius

| Utility | Value | Use |
|---|---|---|
| `rounded-control` | 9999px | Buttons, toggles, inputs, chips, tooltips, sidebar items |
| `rounded-card` | 36px | Dialogs (≥ `md`), sheet top corners, drop zone |
| `rounded-2xl` | 24px | Board cards, menus, popovers, toasts, banners, dialogs on phones |
| `rounded-xl` | 16px | Menu items |
| `rounded-media` | 12px | Thumbnails |
| `rounded-full` | 9999px | Swatches, round icon buttons |

**Concentric rule:** outer radius = inner radius + padding. A board card is `rounded-2xl` (24) with `p-3` (12) around a `rounded-media` (12) thumbnail; 36px looks wrong on a 220px card, so `rounded-card` is kept for large surfaces.

---

## Elevation & shadow

Shadows only for content that overlaps: `shadow-sm` (cards at rest, tooltips), `shadow-md` (menus, popovers), `shadow-lg` (dialogs). Values come from the brand's `--elevation-*`, which already change per theme.

---

## Motion

| Token | Value | Usage |
|---|---|---|
| `--dur-fast` | 160ms | Hover fills, toggles |
| `--dur-base` | 240ms | Popovers, dialogs |
| `--dur-slow` | 480ms | Sheet entrances |
| `ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | Default |
| `ease-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | Swipe snap-back |

With `prefers-reduced-motion: reduce` animations collapse to a fade; spinners and skeletons use `motion-safe:`.

---

## Z-index

`--z-base` 0 · `--z-raised` 10 · `--z-sticky` 50 · `--z-dropdown` 100 (inside a modal: `--z-modal`, via `useFloatingLayer`) · `--z-overlay` 300 · `--z-modal` 400 · `--z-toast` 500 (also the skip link). Usage: `z-(--z-modal)`.

---

## Breakpoints & layout

| Name | Value | Layout |
|---|---|---|
| base | < 768px | Sidebar becomes a left sheet; header actions become icon-only |
| `md` | 768px | Sidebar docked (240px); grid auto-fills ≥ 220px cards |
| `lg` / `xl` / `2xl` | 1024 / 1280 / 1440px | Grid keeps auto-filling |

Every page respects safe areas and works from **320px** wide (iPad Split View / Stage Manager).

---

## Logo

`src/components/brand/logo.tsx` draws the brand SVGs inline so their fills follow the theme:

- `Isologo` (symbol + wordmark, default `h-7` ≈ 110px wide; never below the 96px minimum) in the sidebar and Excalidraw's welcome screen.
- `Isotipo` (symbol only, default `h-8`; ≥ 32px in color).
- `role="img"` + `aria-label="trazo"`, or `decorative` (`aria-hidden`) when the surrounding link already carries the name.
- Favicons, PWA icons and `og.png` come from `trazo-logo/web` (`pnpm brand`); never redraw them by hand.

---

## Iconography

[Lucide](https://lucide.dev), stroke 1.75: 16px in buttons and menu items, 20px for standalone icon buttons, 14px in chips and small controls. Icons are `aria-hidden`; every icon-only control has an accessible name. Status is never color alone (filled vs outlined star, `Gauge` + text, save icon + text).

---

## Radix wrapper rules

All primitives come from `radix-ui`, wrapped in `src/components/ui/<primitive>.tsx`. App code never imports `radix-ui` directly.

1. `function X({ className, ...props }: React.ComponentProps<typeof P.Root>)`; React 19 refs are props.
2. Classes merge with `cn(base, className)`; variants use `cva`; tokens only.
3. Every part gets `data-slot="<primitive>-<part>"`.
4. State styling through Radix data attributes (`data-[state=checked]:`).
5. Overlays render in a portal with the z-index tokens; floating content inside a modal uses `ModalLayer`.
6. Focus: `focus-visible:outline-2 outline-offset-2 outline-accent-bright` on every interactive part.
7. Built-in labels ("Cerrar", toast region) come from `useT()`.
8. Modal content (`DialogContent`, `AlertDialogContent`, `SheetContent`) stops keyboard events from bubbling (`containKeyboard`), so keys pressed in a dialog never reach Excalidraw's document shortcuts behind it.

---

## Components

### Button
Pill (`rounded-control`), `text-control`. Variants `primary`, `outline` (2px `border-strong` ring, the brand ghost), `ghost`, `danger`; sizes `sm` 32px, `md` 40px, `icon` 36px, `icon-sm` 32px. On coarse pointers an `::after` extends the hit area to ≥ 44px. Busy buttons use `aria-disabled` (they keep focus) and change their label ("Descargando…").

### Toggle / ToggleGroup
Pill segments. The pressed state adds `bg-accent-bg text-accent-strong` and a 2px inset `accent-bright` ring (non-color cue).

### Input and `Field`
`fieldClass`: pill, `h-11`, `text-body`, `border-control`, visible 2px focus outline, `aria-invalid:border-error`. Wrap every form control in `Field` (label, help, error wired with `aria-describedby`/`aria-invalid`). Forms validate on submit, move focus to the first invalid field and never leave the submit button disabled without saying why.

### RadioGroup
Radix roving focus (one tab stop, arrow keys). With children it only adds behavior (tag color swatches: the checked swatch gets a 2px ring); without children it draws the standard circle.

### Switch
In settings rows the whole row is a `<label>` of at least 44px; the switch is named by the title and described by the description.

### Dialog / AlertDialog / Sheet
`rounded-2xl` on phones, `rounded-card` from `md`, padding 24/32. Every dialog has a title and a description. Confirmations of destructive actions use `danger`.

### Menus
`DropdownMenu` and `ContextMenu` share `menu-styles.ts`: `rounded-2xl` content, `rounded-xl` items, items ≥ 44px on coarse pointers. **No hover-only actions:** everything in a card's context menu is also in its ⋯ button.

### Toast
`toast({ title, description, variant, action, duration, persistent })`. Errors and warnings are `foreground` (interrupt the screen reader); confirmations are `background`. Default 5s; 10s for errors, warnings and any toast with an action. `persistent` ignores Escape (update available, unsaved changes). Several failures in one operation become one toast.

### Tag chip (`LabelChip`)
`bg-label-{key} text-label-{key}-fg`, `text-label`, pill. `size="bar"` is the collapsed color bar. `decorative` hides it from assistive tech when the name is already next to it.

### Board card
`rounded-2xl`, `p-3`, `bg-surface-1`, `border-default` → `border-strong` on hover/focus. Thumbnail `aspect-[4/3] rounded-media`: the PNG on the board's own canvas color (inline, user data), with `excalidraw-dark-filter` in dark theme; plain `bg-surface-2` while there is none. Title `font-display text-heading` (`<h2>`), meta `text-label text-fg-subtle`. Star (fixed name + `aria-pressed`) and ⋯ menu always visible.

### Skip link and skeleton
`SkipLink` is visually hidden until focused, then a pill at the top left ("Saltar a los tableros"). While boards load the grid shows `motion-safe:animate-pulse` placeholders inside `aria-busy`, with a hidden status message.

---

## Excalidraw canvas

- Excalidraw keeps its own UI. Brand violet replaces `#6965db` through `--color-primary*` (as `var(--violet-*)`); `--ui-font` is General Sans.
- Editor chrome (`EditorTopBar`, and `RoomTopBar` for guests) uses Excalidraw's island variables: "Tableros", the save status (visual only: errors and recovery are announced with toasts), the room island and the title button. It never wraps: only the title truncates.
- **Where the bar goes** (`railLayout`, `src/features/editor/rail-layout.ts`): from 1180px (iPad landscape, desktop) it sits next to Excalidraw's toolbar through `renderTopRightUI`; below that it drops to its own row under the toolbar (`RailRow`, a child of `<Excalidraw>` at z 3: over the canvas, under Excalidraw's menus), right-aligned and full width on phones. Labels ("Tableros", "Guardado", "En vivo", Excalidraw's "Biblioteca") show from 1280px, or 1440px in a room; otherwise those controls are icon-only with an `aria-label`. `globals.css` moves Excalidraw's hint and mobile tool column down by the row's height (`[data-rail="row"]`).
- **Room island** (`RoomPresence`): a green dot plus "En vivo", then the others' avatars overlapped like Google Docs (initials on the person's room color, `readableTextOn`; idle or away at 50% opacity; the followed one with the `accent-bright` outline) and "+N" past 3–4. Tapping it opens the list: you first ("Tú"), then each person with "Abrió la sala" and their state in text, and "Seguir" / "Dejar de seguir" (≥ 44px). Excalidraw's own avatar list is hidden; its cursors and selections get the same color as the avatar (`cursor-color.ts`).
- **No text inputs over the canvas** (iPad Scribble would capture Pencil strokes): the title opens a rename dialog.

---

## Touch & iPad rules

- Viewport zoomable (WCAG 1.4.4). While a canvas is mounted and no app dialog is open, `useCanvasViewport` adds `maximum-scale=1, user-scalable=no` so pinch and double-tap reach Excalidraw.
- Hit areas ≥ 44px; no hover-only affordances; layouts from 320px.
- Pen mode: the pen draws, fingers navigate. The pen hover preview uses the stroke color (user data) and `pointer-events: none`.

---

## Accessibility

- **Contrast:** text ≥ 4.5:1 except `fg-faint`; control boundaries and focus indicators ≥ 3:1.
- **Focus:** always visible. When a board leaves the grid (trash, restore, move, unfavorite, delete) focus moves to the card that takes its place, or to the page heading. Returning from the editor restores the previous dashboard view and focuses the board's card.
- **Structure:** one `<main>` per page with one `<h1>` (the editor's is visually hidden), a labelled `<aside>` and `<nav>`, sidebar sections with headings, unique ids per sidebar instance, a skip link, `/` focuses the search.
- **Live regions:** search announces the number of matches (debounced); loading uses `aria-busy`; save status changes are not announced, failures are.
- **Errors:** route errors explain what to do (private browsing, full storage, database closed by another tab) and offer "Recargar".
- **Automated checks:** `e2e/a11y.ts` (`expectNoA11yViolations`) runs axe (WCAG 2.2 A/AA) in dark and light on the dashboard (filters, trash, 320px + sheet, English), forms with errors, menus, confirmations, settings, the editor chrome and the not-found page.
