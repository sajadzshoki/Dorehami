# Design Tokens — Dorehami

The single source of truth for colour, type, spacing, radius, elevation, and
motion. Everything the UI renders derives from this file: components use the
semantic custom properties it emits, never raw hex values.

Resolution of open items from Phase 0 (see [BRAND](../product/BRAND.md)):

- **D-12 typeface** — Persian: **Vazirmatn** (variable, SIL OFL 1.1), self-hosted
  in `app/assets/fonts/`. Latin: **Inter** (variable, SIL OFL 1.1), self-hosted.
  No third-party font CDN: no request leaks to another origin and no layout shift
  from a blocked host.
- **D-12 dark theme** — derived here from the same hue families as the light
  theme (warm sand surfaces, deep green neutrals, coral accent), then
  contrast-checked. Every pair used for text meets WCAG 2.2 AA (4.5:1) and every
  interactive pair meets the 3:1 non-text threshold.

## 1. Primitive palette

Hue families are stable; the *semantic* layer below decides what a hue means in a
given theme. Values are OKLCH-free plain hex so they can be consumed by CSS, the
brand config, the PWA manifest, and e-mail templates alike.

| Family | Step | Hex | Notes |
| --- | --- | --- | --- |
| coral (brand) | 50 | `#FDF1EC` | tinted surface |
| coral | 100 | `#FADFD3` | tinted surface, badges |
| coral | 300 | `#F2A98D` | dark-theme accent text |
| coral | 500 | `#E56C43` | brand primary (from BRAND §4) |
| coral | 600 | `#C8542E` | primary in light theme (AA on white) |
| coral | 700 | `#A8451F` | pressed state |
| green (deep) | 50 | `#EEF2EF` | tinted surface |
| green | 100 | `#DCE5DF` | borders on tinted surfaces |
| green | 400 | `#7E9C8F` | dark-theme borders |
| green | 700 | `#2F4A40` | dark-theme surface |
| green | 800 | `#253D35` | brand deep (from BRAND §4) |
| green | 900 | `#1A2C26` | dark-theme background |
| sand | 50 | `#FBF9F4` | raised surface (light) |
| sand | 100 | `#F7F4ED` | app background (light, from BRAND §4) |
| sand | 200 | `#EDE8DC` | borders, dividers (light) |
| sand | 300 | `#DCD5C6` | strong borders |
| ink | 900 | `#252925` | primary text (light, from BRAND §4) |
| ink | 700 | `#3D443E` | secondary text (light) |
| ink | 600 | `#5A625C` | muted text (AA on sand-50) |
| ink | 950 | `#141917` | text on tinted light surfaces |
| white | — | `#FFFFFF` | raised surface, inverse text |

## 2. Semantic tokens

Light is the default theme; `[data-theme='dark']` (set by
`@nuxtjs/color-mode` as `<html class="dark">`, mirrored onto `data-theme` for CSS)
overrides it. Tokens are declared once in `app/assets/css/tokens.css`.

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--surface-canvas` | `#F7F4ED` | `#141917` | page background |
| `--surface-raised` | `#FFFFFF` | `#1F2A25` | cards, sheets, popovers |
| `--surface-sunken` | `#EDE8DC` | `#1A2C26` | wells, skeletons, inert areas |
| `--surface-accent-soft` | `#FDF1EC` | `#2F2622` | highlighted rows, brand callouts |
| `--text-primary` | `#252925` | `#F2F1EC` | body and headings |
| `--text-secondary` | `#3D443E` | `#C9CFC9` | supporting copy |
| `--text-muted` | `#5A625C` | `#A3ADA6` | metadata, captions |
| `--text-on-accent` | `#FFFFFF` | `#1A1310` | text on coral fills |
| `--text-link` | `#A8451F` | `#F2A98D` | inline links |
| `--accent` | `#C8542E` | `#E56C43` | primary action fill |
| `--accent-hover` | `#A8451F` | `#F2A98D` | hover/pressed fill |
| `--accent-contrast` | `#FFFFFF` | `#1A1310` | label on the accent fill |
| `--brand-deep` | `#253D35` | `#DCE5DF` | wordmark, deep headings |
| `--border-subtle` | `#EDE8DC` | `#2F4A40` | dividers |
| `--border-strong` | `#DCD5C6` | `#7E9C8F` | input borders (3:1) |
| `--focus-ring` | `#253D35` | `#F2A98D` | 2px focus outline + offset |
| `--success` / `--success-soft` | `#2F6B4F` / `#E7F2EC` | `#8FD3B0` / `#1E3229` | confirmations |
| `--warning` / `--warning-soft` | `#8A5A00` / `#FBF1DC` | `#F0C27B` / `#33281A` | capacity, pending |
| `--danger` / `--danger-soft` | `#A3342B` / `#FBEAE8` | `#F0A19A` / `#37211F` | destructive, errors |
| `--info` / `--info-soft` | `#2A5B7A` / `#E8F1F6` | `#9CC6DE` / `#1B2C35` | neutral notices |
| `--shadow-color` | `37 41 37` | `0 0 0` | RGB triplet for shadows |

Contrast verification lives in `scripts/token-check.mjs`, which parses
`tokens.css` and asserts every documented pair; it runs in CI and in
`pnpm check`, so a palette edit that breaks AA fails the build instead of shipping.

## 3. Typography

| Token | Value |
| --- | --- |
| `--font-sans` | `'Inter Variable'` (Latin) with `'Vazirmatn Variable'` (Persian) as the next family, then system UI fallbacks |
| `--font-display` | `--font-sans` (display weight comes from `--weight-display`) |
| `--text-2xs` … `--text-display` | `0.6875rem`, `0.75rem`, `0.875rem`, `1rem`, `1.125rem`, `1.25rem`, `1.5rem`, `1.875rem`, `2.25rem`, `2.75rem` |
| `--leading-tight` / `--leading-snug` / `--leading-normal` | `1.2` / `1.4` / `1.65` |
| `--weight-regular` / `--weight-medium` / `--weight-semibold` / `--weight-bold` | `400` / `500` / `600` / `700` |

Persian text gets a slightly larger optical size and looser leading because the
Arabic script has more ascender/descender movement: `[lang='fa']` sets
`--leading-normal: 1.75` and `--text-base-adjust: 1.02`. Digits follow the locale
through `Intl`, not through a font feature switch.

Both families are variable (weights 100–900) and shipped as `woff2` with
`font-display: swap`, split by `unicode-range` so a Persian page never downloads
Latin coverage it does not need, and vice versa.

## 4. Spacing, radius, elevation, motion

- **Spacing** — a 4 px scale: `--space-0` … `--space-24` (`0`, `2`, `4`, `8`, `12`,
  `16`, `20`, `24`, `32`, `40`, `48`, `64`, `80`, `96` px). Layout uses
  `--space-4`/`--space-6` between blocks and `--space-2`/`--space-3` inside controls.
- **Radius** — `--radius-xs 6px`, `--radius-sm 8px`, `--radius-md 12px`,
  `--radius-lg 16px`, `--radius-xl 24px`, `--radius-pill 999px`. Cards use `md`,
  sheets and dialogs `lg`, pills and avatars `pill`.
- **Elevation** — three layered, low-opacity shadows (`--shadow-1` resting card,
  `--shadow-2` raised sheet, `--shadow-3` dialog). Dark theme keeps the same
  geometry but a stronger alpha, because light-on-dark shadows are weaker.
- **Motion** — `--duration-fast 120ms`, `--duration-base 180ms`,
  `--duration-slow 260ms`; `--ease-standard cubic-bezier(0.2, 0, 0, 1)`,
  `--ease-exit cubic-bezier(0.4, 0, 1, 1)`. Hover/press transitions use `fast`,
  enter/exit of overlays `base`, and page-level transitions are not animated.
  `@media (prefers-reduced-motion: reduce)` collapses every duration to `1ms` and
  disables transforms/scroll-behaviour.

## 5. Layout tokens

| Token | Value | Purpose |
| --- | --- | --- |
| `--layout-max` | `1200px` | widest content column |
| `--layout-gutter` | `clamp(1rem, 4vw, 2.5rem)` | page padding, logical so it flips with `dir` |
| `--layout-header` | `64px` | sticky header height |
| `--layout-bottom-nav` | `64px` | mobile bottom navigation height |
| `--layout-measure` | `68ch` | readable text width |
| `--breakpoint-*` | `sm 640`, `md 768`, `lg 1024`, `xl 1280` | documented here, implemented in CSS |

## 6. How tokens reach components

1. `app/assets/css/tokens.css` declares the primitives and the semantic layer for
   both themes.
2. `app/utils/brand.ts` holds the *brand identity* (names, tagline, logo mark
   text) and the small subset of colours that must exist outside CSS (theme
   colour meta, manifest). It reads from `runtimeConfig.public.brand`, so a
   re-skin is a configuration change (ADR-0019).
3. `nuxt.config.ts` maps those values into `<meta name="theme-color">`, the
   manifest, and the `lang`/`dir` attributes.
4. Components consume semantic custom properties through Tailwind utilities
   defined in `app/assets/css/main.css` (`bg-surface-raised`, `text-muted`,
   `border-strong`, …). A component that needs a raw hex is a bug; the ESLint rule
   `dorehami/no-hardcoded-brand` fails the build for it.
