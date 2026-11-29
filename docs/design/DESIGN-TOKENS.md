# Design Tokens — Dorehami

The single source of truth for colour, type, spacing, radius, elevation, and
motion. Everything the UI renders derives from this file: components use the
semantic custom properties it emits, never raw hex values.

The system was rebuilt in the UI Redesign phase around **`#ff3030`** as the brand
identity, on a neutral canvas, with a small set of category hues that give events
and communities their own colour. The beige/coral direction from Phase 2 is gone.

Open items resolved here (see [BRAND](../product/BRAND.md)):

- **D-12 typeface** — Persian: **Vazirmatn** (variable, SIL OFL 1.1), self-hosted
  in `app/assets/fonts/`. Latin: **Inter** (variable, SIL OFL 1.1), self-hosted.
  No third-party font CDN: no request leaks to another origin and no layout shift
  from a blocked host.
- **D-12 dark theme** — derived here from the same hue families as the light theme
  (neutral surfaces, the same category hues, a lighter brand step), then
  contrast-checked. Light is the default and the design target.

## 1. The brand colour, and the AA step

`#ff3030` is the identity colour and the value the requirement names. White text on
it measures **3.67:1**, below WCAG AA for body-size labels, so the system keeps the
identity tone and the *fill* tone separate:

| Role | Token | Value | Contrast |
| --- | --- | --- | --- |
| Identity | `--palette-brand` / `--brand` | `#ff3030` | decoration, large display type, marks |
| Interactive fill | `--accent` | `#c81e1e` | **5.74:1** with white — AA |
| Fill hover/press | `--accent-hover` | `#a31717` | 6.52:1 with white |
| Brand text/links | `--brand-strong` | `#c81e1e` | 5.74:1 on white, 5.36:1 on canvas |
| Brand tint | `--brand-soft` | `#fff1f1` | brand text on it passes at 5.2:1 |

Components therefore use `bg-brand` for identity moments (logo mark, date badge,
featured tag, decorative rules) and `bg-accent` wherever a label sits on the fill.
`scripts/token-check.mjs` asserts both facts: that `--brand` is exactly `#ff3030`,
and that `--accent` is *not* that value and passes 4.5:1.

## 2. Primitive palette

Hue families are stable; the semantic layer below decides what a hue means in a
given theme. Values are plain hex so they can be consumed by CSS, the brand
config, the PWA manifest, and e-mail templates alike.

| Family | Steps | Notes |
| --- | --- | --- |
| brand | 50 `#fff1f1`, 100 `#ffe0e0`, 200 `#ffc9c9`, 300 `#ffa8a8`, 400 `#ff6b6b`, 500 `#ff4444`, 600 `#ea2a2a`, 700 `#c81e1e`, 800 `#a31717` | identity + AA steps |
| neutral | 25 `#fbfbfc`, 50 `#f7f7f9`, 100 `#eff1f4`, 200 `#e3e6eb`, 300 `#d0d5dd`, 400 `#8b94a3`, 500 `#6b7482`, 600 `#5b6472`, 700 `#363d49`, 800 `#232935`, 900 `#161a21`, 950 `#101319` | canvas, surfaces, text |
| pink | 100 `#fdeaf3`, 500 `#e64980`, 700 `#b9236c` | music |
| green | 100 `#e7f6ec`, 500 `#2f9e44`, 700 `#14743a` | outdoors, sport |
| indigo | 100 `#f1ecfe`, 500 `#5b5bd6`, 700 `#6d4bd8` | learning |
| orange | 100 `#fff1e6`, 500 `#ff7a1a`, 700 `#b23c0a` | food |
| blue | 100 `#e8f0fe`, 500 `#2f6fed`, 700 `#1d64d8` | tech |
| teal | 100 `#e3f4f7`, 500 `#12b3a6`, 700 `#0b6b7d` | culture |
| amber | 100 `#fff3e0`, 500 `#f5a524`, 700 `#8f5200` | craft, warm surfaces |

Category pairs are chosen so the 700 step sits on the 100 step at **≥ 4.5:1** in
light and the corresponding dark steps stay **≥ 6:1** in dark. Colour is never the
only signal: every chip carries an icon and a label.

## 3. Semantic tokens

Light is the default theme; `.dark` (set by `@nuxtjs/color-mode` on `<html>`) and
`[data-theme='dark']` (set for CSS-only consumers) override it. Tokens are declared
once in `app/assets/css/tokens.css`.

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--surface-canvas` | `#f7f7f9` | `#101319` | page background |
| `--surface-raised` | `#ffffff` | `#181c23` | cards, sheets, popovers |
| `--surface-sunken` | `#eff1f4` | `#20252e` | wells, skeletons, inert areas |
| `--surface-accent-soft` | `#fff1f1` | `#2a1618` | brand callouts, highlighted rows |
| `--surface-warm` | `#fff8ef` | `#241c15` | editorial / host surfaces |
| `--surface-inverse` | `#161a21` | `#f7f7f9` | the dark “how it works” band |
| `--text-primary` | `#161a21` | `#f4f5f7` | body and headings |
| `--text-secondary` | `#363d49` | `#cbd2dc` | supporting copy |
| `--text-muted` | `#5b6472` | `#a9b1bd` | metadata, captions |
| `--text-subtle` | `#6b7482` | `#949cab` | eyebrows, hints (AA on canvas) |
| `--text-on-accent` | `#ffffff` | `#101319` | label on the accent fill |
| `--text-on-photo` | `#f7f7f9` | `#f7f7f9` | copy over photography (never flips) |
| `--surface-photo-scrim` | `#161a21` | `#161a21` | neutral chip behind copy on photos |
| `--surface-switch-knob` | `#ffffff` | `#ffffff` | switch knob on any track |
| `--text-link` | `#c81e1e` | `#ffa8a8` | inline links |
| `--accent` | `#c81e1e` | `#ff6b6b` | primary action fill |
| `--accent-hover` | `#a31717` | `#ffa8a8` | hover/pressed fill |
| `--accent-contrast` | `#ffffff` | `#101319` | label on the fill |
| `--brand` | `#ff3030` | `#ff3030` | identity, marks, large display type |
| `--brand-strong` | `#c81e1e` | `#ffa8a8` | brand headings, links, active nav |
| `--brand-soft` | `#fff1f1` | `#2a1618` | tinted surfaces |
| `--brand-tint` | `#ffe0e0` | `#3a1b1d` | avatar fallback |
| `--border-subtle` | `#e3e6eb` | `#2a313c` | dividers |
| `--border-strong` | `#8b94a3` | `#647082` | input borders (3:1) |
| `--focus-ring` | `#161a21` | `#f7f7f9` | 2px focus outline + offset |
| `--success` / `--success-soft` | `#14743a` / `#e7f6ec` | `#7ee2a8` / `#15301f` | confirmations |
| `--warning` / `--warning-soft` | `#8f5200` / `#fff3e0` | `#ffc46b` / `#33260f` | capacity, pending |
| `--danger` / `--danger-soft` | `#a3342b` / `#fbeeed` | `#ffab9a` / `#3a1f16` | destructive, errors |
| `--info` / `--info-soft` | `#1d64d8` / `#e8f0fe` | `#8ab4ff` / `#1a2740` | neutral notices |

Contrast verification lives in `scripts/token-check.mjs`, which parses
`tokens.css` and asserts every documented pair (**21 pairs per theme**); it runs in
CI and in `pnpm check`, so a palette edit that breaks AA fails the build instead of
shipping.

## 4. Typography

| Token | Value |
| --- | --- |
| `--font-sans` | `'Vazirmatn Variable'` (Persian) then `'Inter Variable'` (Latin), then system UI. Vazirmatn is declared first so Persian copy always gets Persian shapes while Latin digits and English strings keep a UI face. |
| `--text-2xs` … `--text-5xl` | `0.6875rem`, `0.75rem`, `0.875rem`, `1rem`, `1.125rem`, `1.25rem`, `1.5rem`, `1.875rem`, `2.25rem`, `3rem` |
| `--text-display` | `3.5rem` (`3.4rem` under `[lang='fa']`) |
| `--leading-tight` / `--leading-snug` / `--leading-normal` | `1.15` / `1.4` / `1.65` (`1.5` / `1.75` in Persian) |
| `--weight-regular` … `--weight-black` | `400`, `500`, `600`, `700`, `800` |

Display type is `font-black` (800) with tight tracking: the brand voice is a
confident headline, not a quiet one. Body copy stays at 400. Persian gets looser
leading and less negative tracking because the Arabic script has more
ascender/descender movement.

Both families are variable (weights 100–900) and shipped as `woff2` with
`font-display: swap`, split by `unicode-range`.

## 5. Spacing, radius, elevation, motion

- **Spacing** — a compact remapped scale: `--space-0` … `--space-14` (`0`, `2`, `4`,
  `8`, `12`, `14`, `16`, `20`, `24`, `32`, `40`, `48`, `64`, `80`, `96` px).
  Layout uses `--space-8`/`--space-12` between sections and
  `--space-3`/`--space-4` inside controls. Because Tailwind utilities resolve to
  these values, `p-4` is 12 px (not 16), `h-5` is 14 px (not 20) and `w-11` is
  48 px (not 44). When a control needs a standard pixel size (switch tracks,
  knobs, touch targets), write the explicit value — do not assume the default
  Tailwind number.
- **Radius** — deliberately varied rather than one value everywhere:
  `--radius-xs 6`, `--radius-sm 10`, `--radius-md 14`, `--radius-lg 20`,
  `--radius-xl 28`, `--radius-2xl 36`, `--radius-pill 999`. Compact rows use `sm`,
  event cards `lg`, editorial panels `xl`/`2xl`, chips and buttons `pill`,
  communities pure circles. Two organic treatments exist as classes:
  `.corner-leaf` (asymmetric diagonal) and `.corner-arch` (arched top).
- **Elevation** — three layered, low-opacity shadows (`--shadow-1` resting card,
  `--shadow-2` floating rail / sticky panel, `--shadow-3` dialog and hero). Dark
  theme keeps the geometry but a stronger alpha. Shadows are used on *hover and
  floating* surfaces only; grids rest flat with a 1px hairline.
- **Motion** — `--duration-fast 120ms`, `--duration-base 180ms`,
  `--duration-slow 280ms`, `--duration-slower 420ms`; `--ease-standard
  cubic-bezier(0.2, 0, 0, 1)`, `--ease-exit`, `--ease-spring` (for small playful
  rotations on marks). Hover/press use `fast`; overlays and route transitions
  `base`; image zoom `slower`. `@media (prefers-reduced-motion: reduce)` collapses
  every duration to `1ms` and disables transforms and smooth scrolling.

## 6. Layout tokens

| Token | Value | Purpose |
| --- | --- | --- |
| `--layout-max` | `1240px` | widest content column |
| `--layout-gutter` | `clamp(1rem, 4vw, 2.5rem)` | page padding, logical so it flips with `dir` |
| `--layout-header` | `72px` | sticky header height |
| `--layout-bottom-nav` | `68px` | mobile bottom navigation height |
| `--layout-measure` | `68ch` | readable text width |

## 7. How tokens reach components

1. `app/assets/css/tokens.css` declares the primitives and the semantic layer for
   both themes.
2. `app/assets/css/main.css` maps them into Tailwind v4 (`@theme inline`) under
   *different* names (`--color-fg`, `--color-surface`, …) so the theme layer can
   never reference itself, and adds the shared composition utilities (`.page-container`,
   `.rail`, `.media`, `.media-scrim`, `.corner-leaf`, `.skeleton-shimmer`).
3. `app/config/brand.ts` holds the identity (names, tagline, mark, the raw
   `accent: '#ff3030'`) and the theme colours; `pnpm tokens:check` asserts those
   values match the CSS.
4. Components consume semantic utilities (`bg-surface-raised`, `text-fg-muted`,
   `text-brand-strong`, `bg-accent`). A component that needs a raw hex is a bug;
   the ESLint rule `dorehami/no-hardcoded-brand` fails the build for it.

## 8. Imagery tokens and the media pipeline

Photography is part of the design system, and it is generated, not downloaded:

- `public/media/raw/` holds the curated source photographs (10 sources).
- `node scripts/media-build.mjs` crops each source into named art directions —
  `wide` 16:10, `card` 4:3, `tall` 3:4, `square` 1:1 — at 160–1600px, strips
  metadata and writes WebP into `public/media/<name>/`.
- The same script writes `app/data/media.generated.ts`, a typed manifest the
  `<UiAppImage>` component reads. Components never contain a path, so replacing a
  photo with real event media means dropping a file in `raw/` and rebuilding.
- Every page is checked for *distinct* sources: one photo is never used twice in
  one view (`scripts/ui-check.mjs`).
- Overlaid text always sits on `.media-scrim`, so contrast does not depend on
  which photograph is uploaded later.
