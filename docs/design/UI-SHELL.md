# Application Shell & Component Library — Dorehami

Phase 2 deliverable: the visual language (tokens), the reusable component layer,
and the two shells — public and authenticated. Product features are explicitly
**not** part of this build; the shells are real, working chrome around empty
content, and they say so instead of faking data.

- Tokens, type, and contrast rules: [DESIGN-TOKENS](DESIGN-TOKENS.md)
- Locale routing and date policy: [I18N-AND-DATE](../architecture/I18N-AND-DATE.md)
- Brand configuration: [ADR-0019](../decisions/ADR-0019-brand-configuration.md)

## 1. Routes

Every page exists in both locales (`/fa/…`, `/en/…`); a bare URL redirects to the
negotiated locale (`fa` by default, cookie first, then `Accept-Language`).

| Route | Purpose | Shell |
|---|---|---|
| `/` | Home: promise, two real destinations, honest "no events yet" state | public |
| `/discover` | Discovery shell with working filters (city, category, time, format) | public |
| `/calendar` | Month grid — **Jalali in fa, Gregorian in en**, real month navigation | public |
| `/communities` | Empty state explaining that communities arrive later | public |
| `/about` | Positioning and working principles | public |
| `/help` | FAQ on native `<details>` (works without JS) | public |
| `/design` | Living design guide: every component, both themes | public |
| `/app` | Authenticated shell preview — overview | app |
| `/app/preferences` | Working language + theme preferences | app |

`/app` is a **shell preview**, not authentication: there is no login, no session,
no user data, and the page says so in visible copy. Auth is Phase 3.

## 2. Layouts

**Public (`app/layouts/default.vue`)**

- Skip link → `#main-content`; `<main>` is the single content landmark.
- Sticky header: wordmark, five destinations, language switcher, theme toggle,
  shell-preview link, mobile menu button (a disclosure with `aria-expanded` and
  `aria-controls`).
- Mobile bottom tab bar (`AppBottomNav`) with the three primary destinations,
  64 px targets, safe-area padding; hidden from `md` up, where the header nav
  takes over — the two are never visible at the same time.
- Footer: brand, honest scope note, two link groups, theme-agnostic copyright.
- One toast region (`AppToaster`), polite live region.

**Authenticated (`app/layouts/app.vue`)**

- Compact top bar (wordmark, "Preview" badge, language, theme, back to site).
- Desktop sidebar with the two account sections; mobile bottom tabs (two sections
  + back to site).
- An informational alert states that this is a shell preview and that nothing is
  read or stored.
- `noindex` on both app pages.

## 3. Component library

All components live in `app/components/ui/` and are auto-imported with the `Ui`
prefix (`UiAppButton`, `UiAppDialog`, …); layout components use the `Layout`
prefix. Nothing depends on Nuxt UI's components — the library is ours, on top of
Tailwind v4 utilities generated from our tokens.

| Component | Notes |
|---|---|
| `AppButton` | `<button>`, `<NuxtLink>` or `<a>` depending on `to`/`href`; variants primary/secondary/ghost/danger; sizes; loading and disabled states; never a clickable `div` |
| `AppInput` | Label always associated; hint and error wired via `aria-describedby`; `aria-invalid`; error announced with `role="alert"`; optional clear button |
| `AppSelect` | Native `<select>` — platform keyboard and mobile behaviour kept |
| `AppDialog` | Native `<dialog>` + `showModal()`: focus trap, Escape, inert background, top layer; only adds naming and state sync |
| `AppDropdown` | WAI-ARIA menu-button: arrows, Home/End, Escape restores focus, outside pointer-down dismisses |
| `AppTabs` | ARIA tabs: roving tabindex, arrow keys follow reading direction (RTL flips), Home/End |
| `AppBadge` | Status chips; the label always carries the meaning, colour is secondary |
| `AppAvatar` | Deterministic initials fallback; announced once; no broken images |
| `AppSkeleton` | `aria-hidden` shimmer; the surrounding region carries the live status |
| `AppAlert` | info/success/warning/danger → `role="status"` or `role="alert"`; optional dismiss |
| `AppToaster` | Queue in `useAppToast()`; auto-dismiss pauses on hover/focus; polite region |
| `AppEmptyState` | Explains the emptiness and offers the next real action |
| `AppErrorState` | Reusable error surface with a status code and a real way back |
| `AppThemeToggle` | Cycles light → dark → system; label names the current state |
| `AppLocaleSwitcher` | Real links with `hreflang`, pointing at the equivalent page |
| `AppIcon` | Local 18-glyph set; decorative by default, named on request |

Loading and error boundaries: `app/components/AppLoadingShell.vue` (one polite
live region, not a screenful of announcements) and `app/error.vue` (root error
boundary for 404 and 500, locale-aware, `noindex`).

## 4. Accessibility decisions

- One global `:focus-visible` treatment (2 px outline, 2 px offset, token colour
  with ≥3:1 against both themes).
- Semantic landmarks in every shell: `<header>`, `<nav aria-label>`, `<main>`,
  `<footer>`; exactly one `<h1>` per page.
- Keyboard: skip link, disclosure menu, menu-button, tabs, dialog, native select,
  native `<details>` FAQ.
- Reduced motion: `prefers-reduced-motion` collapses all durations to 1 ms and
  disables transforms and smooth scrolling; animations are limited to a skeleton
  sweep and 120–260 ms colour/opacity transitions.
- Direction: no physical `left/right` utilities for layout; logical properties
  (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`) mirror automatically. Arrows in
  calendar navigation flip with the locale.
- Persian digits and date rendering come from `Intl`; code and identifiers use
  `direction: ltr; unicode-bidi: isolate` so they never reorder inside RTL text.
- `dir="auto"` is the rule for user-generated content in later phases (title in
  the design guide already documents it).

## 5. Verification

`pnpm check` and the shell-specific suites:

| Command | What it proves |
|---|---|
| `pnpm tokens:check` | Tokens resolve in both themes; 18 colour pairs meet WCAG 2.2 AA; brand config matches the CSS tokens; locale files have identical keys and placeholders; no copied Persian strings |
| `pnpm test:unit` | Date/calendar logic: Nowruz boundary, Jalali leap years, month lengths, grid alignment (Sat/Sun week starts), Persian digits, month rollover |
| `pnpm ui:check` (production build) | 44 assertions over both locales: status codes, server-rendered `lang`/`dir`, one `h1` + landmarks + skip link per page, no placeholder links, no unprefixed internal links, hreflang alternates, mobile menu, bottom nav, theme control, Jalali vs Gregorian output, 404 boundary |

`pnpm ui:check` needs a running build:

```bash
pnpm build && node .output/server/index.mjs &
node scripts/ui-check.mjs
```

## 6. Deliberately not built

No authentication, sessions, profiles, events, communities, messaging,
notifications, API business logic, or product-domain tables. The pages contain no
fabricated event content: where a real product would list data, the shell shows an
empty state that explains why and what happens next.
