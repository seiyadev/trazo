# Trazo Design System
| | |
|---|---|
| **Version** | v2026.11-app |
| **Status** | Stable (Dark) · Stable (Light) |
| **Derived from** | seiyadev Design System v2026.04 via Rinlua (`rinlua-tasks/DESIGN.md`): same palette, type families, tokens and Radix wrappers |
| **Implementation** | `src/styles/globals.css` (tokens) · `src/components/ui/*` (Radix wrappers) |
| **Last updated** | 2026-12-09 |

This document is the single source of truth for the visual design of Trazo's own UI (dashboard, dialogs, editor chrome). The Excalidraw canvas keeps its own UI, themed with the brand violet (see **Excalidraw canvas**). The brand name is defined once, as `APP_NAME` in `src/lib/constants.ts`. Token values in `globals.css` must match the tables below; if they diverge, this document wins.

---

## How to Use

Components never use hex values or the default Tailwind palette. Every color, radius, shadow and easing comes from a token, consumed through Tailwind utilities generated from `@theme`.

```tsx
// ✅ Do
<div className="bg-surface-2 text-fg-muted border border-border-default rounded-lg" />

// ❌ Don't
<div className="bg-[#1e1e2d] text-zinc-400 dark:bg-white" />
```

- The default Tailwind color palette is removed (`--color-*: initial`), so `bg-red-500` does not exist.
- Never use the `dark:` variant. Theme differences live **only** in tokens.
- Use arbitrary values only for one-off geometry (e.g. `w-[272px]`), never for colors.

### Theme contract

Theme is controlled via `data-theme` on `<html>`. The preference lives in `localStorage` (`trazo:theme`, see `THEME_STORAGE_KEY`); an inline script in `index.html` applies it before first paint (no flash).

| Preference (`trazo:theme`) | `<html>` attribute | Result |
|---|---|---|
| *(missing)* = `auto` | *(no attribute)* | Follows `prefers-color-scheme` |
| `dark` | `data-theme="dark"` | Dark |
| `light` | `data-theme="light"` | Light |

`useTheme` (`src/lib/theme.ts`) writes the key, updates the attribute and exposes the resolved theme, which is passed to Excalidraw's `theme` prop. Toggling the theme from Excalidraw's menu updates the same store.

---

## Fonts

Three variable families, self-hosted with `@fontsource-variable/*` (imported in `globals.css`), so the app works offline. Wired into Tailwind's `font-*` utilities in `@theme`.

| Family | Utility | Role |
|---|---|---|
| **Space Grotesk** | `font-display` | Page titles, board titles, wordmark |
| **Inter** | `font-body` (default on `body`) | Body text, inputs, Excalidraw's UI font (`--ui-font`) |
| **JetBrains Mono** | `font-mono` | Buttons, labels, chips, counters, eyebrows |

---

## Color

Colors are split into **primitives** (raw ramps, only used to author tokens) and **semantic tokens** (named by intent, theme-aware). Components use semantic tokens only.

### Primitives

#### Violet: brand / accent

| Primitive | Hex |
|---|---|
| `violet/50` | `#f6f3ff` |
| `violet/100` | `#ede8fe` |
| `violet/200` | `#dcd6fd` |
| `violet/300` | `#c4b5fd` |
| `violet/400` | `#a78bfa` |
| `violet/500` | `#8c63ed` |
| `violet/600` | `#754cd7` |
| `violet/700` | `#5e39b7` |
| `violet/800` | `#3f248e` |
| `violet/900` | `#2a1561` |
| `violet/950` | `#190a3b` |

#### Ink: neutrals with a slight violet cast

| Primitive | Hex |
|---|---|
| `ink/0` | `#fafafd` |
| `ink/50` | `#f4f4f9` |
| `ink/100` | `#ebebf4` |
| `ink/200` | `#dbdbe8` |
| `ink/300` | `#b8b8c8` |
| `ink/400` | `#888899` |
| `ink/500` | `#636378` |
| `ink/600` | `#47475e` |
| `ink/700` | `#2e2e42` |
| `ink/800` | `#1e1e2d` |
| `ink/900` | `#14141f` |
| `ink/950` | `#0d0d15` |

#### Lime: signal only

| Primitive | Hex |
|---|---|
| `lime/400` | `#a3e635` |
| `lime/500` | `#84cc0d` |

---

### Semantic tokens

| Token | Utility examples | Dark | Light | Usage |
|---|---|---|---|---|
| `--color-bg-default` | `bg-bg-default` | `#0d0d15` | `#fafafd` | Page background, board canvas |
| `--color-bg-elevated` | `bg-bg-elevated` | `#14141f` | `#fafafd` | Dialogs, sheets, popovers, menus |
| `--color-bg-sunken` | `bg-bg-sunken` | `#0d0d15` | `#f4f4f9` | Inputs, textareas, code blocks |
| `--color-surface-1` | `bg-surface-1` | `#14141f` | `#fafafd` | List columns, app header |
| `--color-surface-2` | `bg-surface-2` | `#1e1e2d` | `#f4f4f9` | Cards, board tiles, menu item hover |
| `--color-surface-3` | `bg-surface-3` | `#2e2e42` | `#ebebf4` | Hover / pressed states |
| `--color-fg-default` | `text-fg-default` | `#f4f4f9` | `#0d0d15` | Primary text |
| `--color-fg-muted` | `text-fg-muted` | `#b8b8c8` | `#47475e` | Secondary text |
| `--color-fg-subtle` | `text-fg-subtle` | `#888899` | `#636378` | Tertiary text, icons |
| `--color-fg-faint` | `text-fg-faint` | `#636378` | `#888899` | Placeholders, disabled (decorative only, < 4.5:1) |
| `--color-accent` | `bg-accent` `text-accent` | `#754cd7` | `#5e39b7` | Primary buttons, links, selection |
| `--color-accent-hover` | `bg-accent-hover` | `#5e39b7` | `#754cd7` | Hover of accent fills (darker in dark mode so light text keeps AA) |
| `--color-accent-fg` | `text-accent-fg` | `#fafafd` | `#fafafd` | Text/icons on accent fills |
| `--color-accent-bright` | `ring-accent-bright` | `#a78bfa` | `#8c63ed` | Focus rings, drop indicators |
| `--color-accent-strong` | `text-accent-strong` | `#c4b5fd` | `#5e39b7` | Accent text on neutral backgrounds |
| `--color-accent-bg` | `bg-accent-bg` | `#2a1561` | `#f6f3ff` | Tinted backgrounds (selected filter, drop zone) |
| `--color-signal` | `bg-signal` | `#a3e635` | `#84cc0d` | Realtime "connected" dot only |
| `--color-border-default` | `border-border-default` | `#1e1e2d` | `#dbdbe8` | Standard borders (also the global default border color) |
| `--color-border-strong` | `border-border-strong` | `#2e2e42` | `#b8b8c8` | Outline buttons, card hover |
| `--color-border-faint` | `border-border-faint` | `#14141f` | `#ebebf4` | Subtle dividers |
| `--color-border-control` | `border-border-control` | `#707088` | `#7a7a8c` | Boundaries of form controls (inputs, textareas, selects, checkboxes, radios, switches): ≥ 3:1 on every surface (WCAG 1.4.11) |

> **Changes from seiyadev DS:**
> - Primary buttons used dark text on violet (3.6:1, fails WCAG AA). This app adds `--color-accent-fg` (light text): 5.3:1 on `#754cd7`, 7.3:1 on `#5e39b7`.
> - Dark `--color-accent-hover` is `violet/700` (`#5e39b7`, 7.3:1 with light text) instead of `violet/500` (3.9:1): the button darkens on hover in dark mode.
> - `--color-border-control` is new: `border-default` (~1.2:1) made input boundaries invisible.

### Status

| Token | Dark | Light | Usage |
|---|---|---|---|
| `--color-error` | `#f87171` | `#b91c1c` | Destructive actions, overdue due dates, validation |
| `--color-error-bg` | `#2d0f0f` | `#fef2f2` | Error toast / alert background |
| `--color-warning` | `#fbbf24` | `#b45309` | Due soon (< 24h) |
| `--color-warning-bg` | `#2d1f08` | `#fffbeb` | Warning background |
| `--color-success` | `#4ade80` | `#15803d` | Due date completed, checklist done |
| `--color-success-bg` | `#0b2414` | `#f0fdf4` | Success background |
| `--color-info` | `#60a5fa` | `#2563eb` | Informational text |
| `--color-info-bg` | `#0c1a2e` | `#eff6ff` | Info background |

> Light `warning` changed from `#d97706` (3.1:1) to `#b45309` (4.8:1), and light `error` from `#dc2626` (4.4:1 on `error-bg`) to `#b91c1c` (5.9:1), so both pass AA as text on their tinted backgrounds.

### Label palette

The ten label colors, used by Trazo's **tags** (global, shared by every board): one color from this palette (or a custom hex, see below) plus a name. `tags.color` stores the palette key or the hex.

Each color has two tokens: `--color-label-{key}` (chip fill) and `--color-label-{key}-fg` (text on the chip). Dark uses the 400 step, light uses the 500 step. All text pairs are ≥ 4.8:1.

| Key | Dark fill | Dark fg | Light fill | Light fg |
|---|---|---|---|---|
| `green` | `#4ade80` | `#0d0d15` | `#22c55e` | `#0d0d15` |
| `yellow` | `#facc15` | `#0d0d15` | `#eab308` | `#0d0d15` |
| `orange` | `#fb923c` | `#0d0d15` | `#f97316` | `#0d0d15` |
| `red` | `#f87171` | `#0d0d15` | `#ef4444` | `#0d0d15` |
| `purple` | `#c084fc` | `#0d0d15` | `#a855f7` | `#0d0d15` |
| `blue` | `#60a5fa` | `#0d0d15` | `#3b82f6` | `#0d0d15` |
| `sky` | `#38bdf8` | `#0d0d15` | `#0ea5e9` | `#0d0d15` |
| `lime` | `#a3e635` | `#0d0d15` | `#84cc16` | `#0d0d15` |
| `pink` | `#f472b6` | `#0d0d15` | `#ec4899` | `#0d0d15` |
| `black` | `#888899` | `#0d0d15` | `#47475e` | `#fafafd` |

- Default labels on a new board: `green`, `yellow`, `orange`, `red`, `purple`, `blue` (unnamed).

#### Custom label colors

Besides the ten palette keys, a label can use a custom color: a lowercase `#rrggbb` (DB check: palette key or `^#[0-9a-f]{6}$`). It is chosen in the label editor ("Custom" swatch → native color picker + hex field; `#rgb` shorthand and uppercase are normalized).

- **Same fill in both themes.** It is user data, so it is the one documented exception to "no hex in components" (applied as an inline style by `LabelChip`).
- **Text is automatic:** `#000000` or `#ffffff`, whichever contrasts more (`readableTextOn` in `src/lib/labels/colors.ts`). Pure black/white guarantee ≥ 4.58:1 on any fill; the ink tokens would drop to ~4.3:1 on mid-tone fills.
- Keeps the `--label-ring` inset ring, so very light fills stay visible in light mode.
- Sorting: palette labels first in palette order, then custom ones.
- Unnamed custom labels are announced as "Custom #rrggbb label".
- In light mode, light fills (yellow, lime, green) have low contrast against surfaces, so chips get a 1px inset ring: `--label-ring` (`transparent` dark, `rgb(13 13 21 / 0.12)` light).
- Color is never the only signal when a label has a name: the name is always rendered on the expanded chip and in the filter list.

---

## Typography

| Style | Utility | Family | Weight | Size / line-height | Tracking | Usage |
|---|---|---|---|---|---|---|
| `heading` | `text-heading` | Space Grotesk | 700 | 24px / 1.2 | −0.01em | Page and board titles |
| `heading-sm` | `text-heading-sm` | Space Grotesk | 500 | 16px / 1.3 | 0 | List titles, dialog titles, section headings |
| `body` | `text-body` | Inter | 400 | 16px / 1.6 | 0 | Markdown body, inputs (16px prevents iOS zoom) |
| `body-sm` | `text-body-sm` | Inter | 400–500 | 14px / 1.45 | 0 | Card titles, comments, menu items |
| `mono` | `text-mono` | JetBrains Mono | 500 | 13px / 1.4 | 0 | Buttons, CTAs |
| `mono-sm` | `text-mono-sm` | JetBrains Mono | 400 | 11px / 1.4 | +0.04em | Eyebrows (uppercase), badges, counters, label names |
| `wordmark` | `text-wordmark` | Space Grotesk | 700 | 15px / 1.3 | 0 | `APP_NAME` wordmark |

The seiyadev `display` (84px), `display-md` (48px) and `body-lg` styles are dropped: this is an app, not a marketing site.

> `cn()` is configured with these custom sizes (`extendTailwindMerge`). Without that, `cn("text-fg-muted", "text-mono-sm")` would drop the color class.

---

## Spacing

The 4px grid maps 1:1 onto Tailwind's default spacing scale (`--spacing: 0.25rem`): `p-1` = 4px, `gap-3` = 12px, `px-5` = 20px. There are no separate `--space-*` tokens. Every gap, padding and margin is a multiple of 4px; 2px (`0.5`) and 6px (`1.5`) are allowed only inside dense controls (chips, menu items).

---

## Border radius

| Token | Utility | Value | Typical use |
|---|---|---|---|
| `--radius-xs` | `rounded-xs` | 2px | Label bars (collapsed) |
| `--radius-sm` | `rounded-sm` | 4px | Label chips, badges, checkboxes |
| `--radius-md` | `rounded-md` | 8px | Buttons, inputs, cards, menu items |
| `--radius-lg` | `rounded-lg` | 12px | List columns, board tiles, popovers |
| `--radius-xl` | `rounded-xl` | 16px | Dialogs (desktop) |
| `--radius-2xl` | `rounded-2xl` | 24px | Bottom sheets (top corners) |
| `--radius-full` | `rounded-full` | 9999px | Avatars, pills, tab indicators |

---

## Elevation & shadow

Shadows communicate Z-position and are used only when an element overlaps content. The color part is a per-theme variable, because Tailwind inlines the shadow value at build time.

| Token | Utility | Value | Shadow color (dark / light) | Usage |
|---|---|---|---|---|
| `--shadow-sm` | `shadow-sm` | `0 1px 3px var(--shadow-color-sm)` | `rgb(0 0 0/.25)` / `rgb(0 0 0/.10)` | Cards at rest |
| `--shadow-md` | `shadow-md` | `0 4px 16px var(--shadow-color-md)` | `rgb(0 0 0/.30)` / `rgb(0 0 0/.15)` | Popovers, menus, lifted card |
| `--shadow-lg` | `shadow-lg` | `0 8px 32px var(--shadow-color-lg)` | `rgb(0 0 0/.40)` / `rgb(0 0 0/.20)` | Dialogs, drag preview |

---

## Motion

| Token | Value | Usage |
|---|---|---|
| `--dur-fast` | 160ms | Hover fills, chip toggles |
| `--dur-base` | 240ms | Popovers, dialogs, list reflow |
| `--dur-slow` | 480ms | Sheet entrances |
| `--ease-out` (`ease-out`) | `cubic-bezier(0.22, 1, 0.36, 1)` | Default |
| `--ease-in-out` (`ease-in-out`) | `cubic-bezier(0.65, 0, 0.35, 1)` | Balanced transitions |
| `--ease-spring` (`ease-spring`) | `cubic-bezier(0.34, 1.56, 0.64, 1)` | Card lift, swipe snap-back |

Usage in Tailwind: `transition-colors duration-(--dur-fast) ease-out`.

`prefers-reduced-motion: reduce`: CSS animations and transitions collapse to 1ms with a single iteration (skeletons use `motion-safe:animate-pulse`), lift scale and drag-preview rotation are removed (`motion-reduce:`), and scrolling from JS (`scrollIntoView`, auto-scroll paging) uses `behavior: "auto"`.

---

## Z-index

| Token | Value | Usage |
|---|---|---|
| `--z-base` | 0 | Normal flow |
| `--z-raised` | 10 | Lifted card, sticky list header |
| `--z-sticky` | 50 | App header, mobile list tabs |
| `--z-dropdown` | 100 | Popovers, menus, tooltips (inside a dialog/sheet they use `--z-modal`) |
| `--z-overlay` | 300 | Dialog / sheet backdrop |
| `--z-modal` | 400 | Dialogs, sheets |
| `--z-toast` | 500 | Toasts |
| `--z-drag` | 600 | Drag preview layer (above everything) |

Usage: `z-(--z-modal)`.

> **Change from seiyadev DS:** `--z-sticky` was 200, above `--z-dropdown` (100), so menus opened from the sticky header rendered under it. Sticky is now 50.

---

## Tailwind v4 mapping

`src/app/globals.css` declares every semantic token inside `@theme static` (dark values), resets the default namespaces with `initial`, and overrides colors and shadow colors for light mode inside `@layer base`. Utilities follow Tailwind's namespace rules:

| Namespace | Example tokens | Example utilities |
|---|---|---|
| `--color-*` | `--color-surface-2`, `--color-label-red` | `bg-surface-2`, `text-fg-muted`, `border-border-strong`, `ring-accent-bright`, `bg-label-red text-label-red-fg` |
| `--font-*` | `--font-display` | `font-display`, `font-body`, `font-mono` |
| `--text-*` | `--text-body-sm` | `text-body-sm`, `text-mono-sm` |
| `--radius-*` | `--radius-lg` | `rounded-lg` |
| `--shadow-*` | `--shadow-md` | `shadow-md` |
| `--ease-*` | `--ease-spring` | `ease-spring` |
| `--breakpoint-*` | `--breakpoint-2xl: 90rem` | `2xl:` |
| other (`--dur-*`, `--z-*`) | plain CSS variables | `duration-(--dur-fast)`, `z-(--z-modal)` |

---

## Breakpoints & layout

| Name | Value | Layout |
|---|---|---|
| base | < 768px | Phone / iPad Split View: sidebar becomes a sheet, grid 1–2 columns |
| `md` | 768px | Tablet: sidebar docked (240px), grid auto-fills ≥ 220px cards |
| `lg` | 1024px | Desktop |
| `xl` / `2xl` | 1280 / 1440px | Wide; grid keeps auto-filling |

- Every page is `h-dvh` (on `#root`) and respects safe areas (`env(safe-area-inset-*)`).
- Layouts must work from **320px** wide (iPad Split View / Stage Manager).

---

## Iconography

[Lucide](https://lucide.dev) via `lucide-react`.

- 16px inside buttons and menu items (including `sm` buttons), 20px for standalone `icon` buttons, 14px inside chips and small inline controls, 12px (stroke 2) for card-front badges. Stroke width 1.75.
- Status is never shown by color alone: favorites use a filled vs outlined `Star`, the performance notice pairs `Gauge` with text, save status pairs an icon with "Guardado" / "Guardando…".
- Color inherits `currentColor`, normally `text-fg-subtle`, or `text-fg-default` on hover.
- Every icon-only control has an accessible name (`aria-label`, or `AccessibleIcon` from Radix).

---


---

## Radix wrapper rules

All primitives come from the unified `radix-ui` package and are wrapped in `src/components/ui/<primitive>.tsx` (copied from Rinlua). App code imports from `@/components/ui/*`, never from `radix-ui` directly.

1. **Signature:** `function X({ className, ...props }: React.ComponentProps<typeof P.Root>)`. React 19 refs are props, so there is no `forwardRef`.
2. **Styling:** merge classes with `cn(base, className)`. Tokens only. Variants use `cva`.
3. **Slots:** every rendered part gets `data-slot="<primitive>-<part>"` for targeted styling and tests.
4. **State styling** uses Radix data attributes: `data-[state=open]:`, `data-[highlighted]:`, `data-[disabled]:`.
5. **Portals:** overlay parts render inside `Portal` and use the z-index tokens. Floating content opened inside a dialog uses `ModalLayer` / `useFloatingLayer` (`layer.tsx`).
6. **Focus:** `focus-visible:outline-2 outline-offset-2 outline-accent-bright` on every interactive part.
7. **Copy, don't fork:** when Rinlua improves a wrapper, copy it over; Trazo-only changes are the Spanish labels and the 44px touch targets.

---

## Components

### Button

- Variants `primary`, `outline`, `ghost`, `danger`; sizes `sm` (32px), `md` (40px), `icon` (36px), `icon-sm` (32px).
- On touch screens (`pointer-coarse`) an `::after` extends every button's hit area to **≥ 44px** without changing the layout (iPad HIG).
- Labels in `font-mono text-mono`; icons 16px, stroke 1.75.

### Input

- `fieldClass` from `input.tsx`: `border-border-control` (≥ 3:1 on every surface), focus ring `accent-bright`.

### Switch

`src/components/ui/switch.tsx` (from Rinlua). On coarse pointers an `after` pseudo-element extends the hit area to 44px. In settings rows, the whole row is a `<label>` of at least 44px (`min-h-11`); the switch takes its name from the title (`aria-labelledby`) and its description via `aria-describedby`.

### Dialog / Popover / Menu / Toast

- Same as Rinlua: `DialogContent` (sizes, close button "Cerrar"), `DropdownMenu` and `ContextMenu` share `menu-styles.ts`, toasts via `toast({ title, description, variant, action })` with `<Toaster />` mounted once in `RootLayout`.
- **No hover-only actions.** Every action reachable from a card's context menu is also in its ⋯ menu button (touch has no right click; long-press is reserved).

### Tag chip (`LabelChip`)

- Fill `bg-label-{key}`, text `text-label-{key}-fg`, `text-mono-sm`, radius `sm`, padding `px-2 py-0.5`, ring `--label-ring`.
- Custom hex tags keep the same fill in both themes; text is `readableTextOn(hex)` (`src/lib/labels/colors.ts`).
- Tags are global (shared by every board), unlike Rinlua's per-board labels.

### Board card

- Surface `bg-surface-1`, border `border-border-default`, radius `lg`, hover/focus `border-border-strong` + `shadow-sm`.
- Thumbnail area `aspect-[4/3]`, `bg-surface-2` while there is no thumbnail. The PNG is rendered in light mode on the board's own canvas color, which also fills the area around it (inline style: user data, like custom tag colors). In the dark theme the whole area gets the `excalidraw-dark-filter` utility (`invert(93%) hue-rotate(180deg)`, the same filter Excalidraw applies to its canvas).
- Title `font-display text-heading-sm` (1 line, ellipsis), meta `font-mono text-mono-sm text-fg-subtle` (relative date via `Intl.RelativeTimeFormat("es")`).
- Favorite star (`Star`, filled `text-warning` when on) and ⋯ menu are always visible (not on hover).
- Performance notice: `Gauge` icon + "Muchos trazos" chip in `text-warning` when `freedrawCount ≥ FREEDRAW_WARN_THRESHOLD`.

---

## Excalidraw canvas

- Excalidraw keeps its own UI. Brand violet replaces Excalidraw's `#6965db` through `--color-primary*`, `--color-surface-primary-container` and `--color-selection` (light on `.excalidraw`, dark on `.excalidraw.theme--dark`, prefixed with `:root` to beat the package CSS that loads later).
- `--ui-font` is Inter.
- Editor chrome (title button, save status) renders through `renderTopRightUI`, using the same tokens and wrappers.
- **No text inputs over the canvas** (iPad Scribble would capture Pencil strokes): the board title is a button that opens a rename dialog.

---

## Touch & iPad rules

- Viewport: `width=device-width, initial-scale=1, viewport-fit=cover` (zoomable, WCAG 1.4.4). While a canvas is mounted, `useCanvasViewport` adds `maximum-scale=1, user-scalable=no` (same as excalidraw.com) so pinch/double-tap reach Excalidraw.
- `overscroll-behavior: none`, `-webkit-touch-callout: none`, `touch-action: manipulation` on the app; the canvas sets `touch-action: none` itself.
- Hit areas ≥ 44px; no hover-only affordances; layouts work from 320px wide.
- One editor mounted at a time; the dashboard shows static thumbnails only.
- **Pen mode:** the pen draws and fingers navigate (one finger pans if enabled, two fingers pinch-zoom). Fingers never draw or select on the canvas; finger double-tap and long-press do nothing there.
- **Pen hover preview:** a circle under a hovering pen with the stroke's width and color. Its color is the user's stroke color (user data, the one inline color allowed); in dark theme it takes `excalidraw-dark-filter` to match the inverted canvas. `pointer-events: none`, `z-(--z-raised)`.

---

## Accessibility

- **Contrast:** every text token pair ≥ 4.5:1, except `fg-faint` (placeholders and disabled text only: never informational copy); control boundaries ≥ 3:1 (`border-control`).
- **Focus:** always visible via `outline-accent-bright` with a 2px offset. After a board disappears from the grid (trash, move away) focus moves to its neighbor, never to `<body>`.
- **Hit targets:** at least 44×44px on touch (`pointer-coarse` hit areas).
- **Structure:** one `<main>` per page; the dashboard view name is the `<h1>`; sidebar sections are `<nav>` with headings.
- **Automated checks:** axe-core runs in the e2e suite on the dashboard (dark and light) and on the pen settings.
- **Dialogs:** use Radix focus management (rename, folders, tags, settings, confirmations).
- **Language:** `<html lang="es">`; all UI copy is Spanish.
