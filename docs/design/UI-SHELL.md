# Application Shell, Pages & Component Library — Dorehami

Phase 2 delivered the visual language (tokens), the component layer, and the two
shells. The **UI Redesign phase** rebuilt the surfaces on top of that foundation:
a `#ff3030` identity, a Persian-first discovery experience, real photography, and
a component set rich enough that every page has its own composition.

Product features are still explicitly **not** part of this build. Where a real
product would list data, the redesign renders a **clearly-labelled sample set**
(`app/data/events.ts`) so the interface can be designed and reviewed against
realistic content. Nothing is fetched, persisted, or sent to the API; replacing
the sample set with real data is a composable swap, not a rewrite.

- Tokens, type, contrast, imagery pipeline: [DESIGN-TOKENS](DESIGN-TOKENS.md)
- Locale routing and date policy: [I18N-AND-DATE](../architecture/I18N-AND-DATE.md)
- Brand configuration: [ADR-0019](../decisions/ADR-0019-brand-configuration.md)

## 1. Routes

Every page exists in both locales (`/fa/…`, `/en/…`); a bare URL redirects to the
negotiated locale (`fa` by default, cookie first, then `Accept-Language`).

| Route | Composition | Shell |
| --- | --- | --- |
| `/` | Discovery homepage: hero + live event card, featured row, category grid, horizontal rail, online/community split, dark “how it works” band, editorial close | public |
| `/discover` | Sticky search, category chip rail, desktop filter column, mosaic results (first card larger), skeleton/empty states | public |
| `/calendar` | Month grid (Jalali fa / Gregorian en) with per-day category dots, day panel, monthly pick | public |
| `/events/[id]` | Full-bleed photo header, facts grid, host strip, community link, sticky booking panel, similar events | public |
| `/communities` | Featured community block, searchable/sortable directory of circular marks | public |
| `/communities/[id]` | Cover with overlapping mark, upcoming events as wide rows, member and related panels | public |
| `/about` | Editorial: one large portrait crop, typographic promise, numbered principles | public |
| `/help` | FAQ on native `<details>` + sticky help panel | public |
| `/design` | Living guide: brand, categories, cards, every component, both themes | public |
| `/app` | Signed-in overview preview: next event, upcoming rows, saved list | app |
| `/app/preferences` | Working language + theme preferences, profile note | app |

Unknown event or community ids throw a 404 through the error boundary.

`/app` is a **shell preview**, not authentication: there is no login, no session,
no user data, and the page says so in visible copy. Auth is a later phase.

## 2. Layouts

**Public (`app/layouts/default.vue`)**

- Skip link → `#main-content`; `<main>` is the single content landmark.
- Sticky, translucent header: wordmark, a development-data badge when
  `DEV_MOCK_DATA` is on (icon-only below 380 px, label above), pill search that
  submits to `/discover?q=…`, three primary destinations with an active underline
  from `lg`, and the account shortcut from `xl`. Below `xl` the menu button opens a
  side drawer with search, every primary and secondary destination, the account
  link, language and theme; at `lg` the header primary nav and the drawer coexist
  because the drawer is the only route to account/organizer at that width.
- Floating bottom island (`AppBottomNav`), the selected Concept 4: a raised rounded
  container (`max-w-[27rem]`) floating 14 px above `env(safe-area-inset-bottom)`
  with **five** destinations in reading order — my events, communities, **home**,
  calendar, discover. Home is a raised `#ff3030` rounded-square tile that breaks the
  bar's top edge, carries a white Tabler `home`, and has two decorative red strokes
  off its top-right (`aria-hidden`, `pointer-events-none`). Every tab is a ≥56 px
  cell with an icon over a label; the active one gets a soft brand pill and
  `aria-current="page"` (home uses an exact path match because `/fa` prefixes every
  route). Below `lg` only; `--layout-bottom-offset` (bar + gap + safe area + 2 rem)
  is the single value pages use for bottom clearance.
- Footer: brand, tagline, the honest scope note, two link groups. Hidden below
  `lg`, where the bottom island is the navigation.
- One toast region (`AppToaster`), polite live region.

**Authenticated (`app/layouts/app.vue`)**

- The **same** public header, footer and floating island; account pages add a
  desktop sidebar with overview, notifications and preferences. There is no
  route-specific mobile bar, so the island's geometry and active state do not change
  when moving between public and account pages.
- The sidebar is sticky from `lg`; below `lg` the island's “My events” destination
  marks `/app` and its preferences child as current.

## 3. Component library

Components live in `app/components/ui/` and are auto-imported with the `Ui` prefix
(`UiAppButton`, `UiAppEventCard`, …); layout components use `Layout`. Beware the
directory-prefix trap: `ui/AppIcon.vue` is `UiAppIcon`, `layout/AppLogo.vue` is
`LayoutAppLogo`, and an unmatched tag renders `<!---->` with no build warning.

**Media and identity**

| Component | Notes |
| --- | --- |
| `AppImage` | Reads the generated manifest, emits `srcset`/`sizes`, owns the aspect ratio (no layout shift), lazy by default, optional zoom and scrim; falls back to the largest available crop |
| `AppDateBadge` | Weekday / day / month block with four tones (solid, soft, paper, ink) and a `<time datetime>`; size-aware |
| `AppCategoryChip` | Icon + label + the category's hue; colour is never the only signal |
| `AppCommunityMark` | Circular photo when one exists, otherwise a deterministic monogram in a category hue |

**Composition**

| Component | Notes |
| --- | --- |
| `AppEventCard` | Three compositions: `portrait` (tall photo), `wide` (photo beside details), `compact` (date badge, no photo) |
| `AppSectionHeader` | Title, hint, “see all”, and optional rail arrows that follow reading direction |
| `AppRail` | Scroll-snapping horizontal rail, keyboard scrollable, RTL-aware arrows |
| `AppFilterChips` | Single-select chips with roving arrow keys and `aria-pressed` |

**Controls and feedback**

| Component | Notes |
| --- | --- |
| `AppButton` | `<button>`, `<NuxtLink>` or `<a>` by `to`/`href`; primary/secondary/ghost/danger; press scale; never a clickable `div` |
| `AppInput` | Label always associated; hint/error via `aria-describedby`; error announced with `role="alert"` |
| `AppSelect` | Native `<select>` — platform keyboard and mobile pickers kept; optional hidden label |
| `AppDialog` | Native `<dialog>` + `showModal()`: focus trap, Escape, inert background |
| `AppDropdown` | WAI-ARIA menu-button: arrows, Home/End, Escape restores focus |
| `AppTabs` | ARIA tabs; arrow keys follow reading direction |
| `AppBadge` / `AppAlert` | Status colour + label; alerts map to `role="status"` or `role="alert"` |
| `AppAvatar` | Deterministic initials fallback, optional ring for photography |
| `AppSkeleton` / `AppToaster` | `aria-hidden` shimmer; queued toasts that pause on hover/focus |
| `AppLoader` | The one loading indicator: an inline SVG ring on `currentColor`, used by buttons, `AppLoadingShell`, the design page and the discovery pending state. Swapping the `<path>` adopts final artwork without touching callers |
| `AppMark` | The supplied brand artwork from `public/brand/` (`scripts/brand-mark.mjs` trims and emits 512/256 WebP + the touch icon); the header, footer and browser icon read the same source |
| `AppEmptyState` / `AppErrorState` | Explain the state and offer a real next action |
| `AppThemeToggle` / `AppLocaleSwitcher` | Light → dark → system; real locale links with `hreflang` |
| `AppIcon` | One set: `@tabler/icons-vue`, 24px grid, uniform 1.75 stroke, ~70 named glyphs with filled variants for selected states |

Loading and error boundaries: `app/components/AppLoadingShell.vue` (one polite live
region) and `app/error.vue` (root boundary for 404 and 500, locale-aware,
`noindex`).

## 4. Design decisions worth knowing

- **One photo, one place.** The homepage is a running order: an event appears once,
  and the next section continues from there. `ui:check` asserts that no page repeats
  a media source.
- **Not every section is a card grid.** Feature rows, horizontal rails, compact
  lists, editorial panels, a dark band, and circular community marks alternate
  deliberately. Card radius, date-badge tone, and image crop change by context.
- **Mobile-first composition.** The bottom nav is the primary navigation; rails are
  draggable; the filter column collapses into a disclosure; the booking panel is the
  only sticky element on an event page, and only from `lg` up.
- **Motion is small and purposeful.** 120–420 ms; hover lift on cards, image zoom,
  arrow nudge, chip colour, disclosure slide, route cross-fade. All of it collapses
  under `prefers-reduced-motion`.

## 5. Accessibility decisions

- One global `:focus-visible` treatment (2 px outline, 2 px offset, token colour
  with ≥ 3:1 against both themes).
- Semantic landmarks in every shell: `<header>`, `<nav aria-label>`, `<main>`,
  `<footer>`; exactly one `<h1>` per page.
- Keyboard: skip link, disclosure menu, menu-button, tabs, dialog, native select,
  native `<details>` FAQ, horizontally scrollable rails (`tabindex="0"` + label).
- Direction: no physical `left/right` layout utilities; logical properties
  (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`) mirror automatically. Calendar
  arrows, rail arrows and “see all” chevrons flip with the locale.
- Persian digits and dates come from `Intl`; code and identifiers use
  `direction: ltr; unicode-bidi: isolate`.
- No emoji anywhere in the interface; every icon is an SVG from one library.

## 6. Verification

`pnpm check` plus the shell-specific suites:

| Command | What it proves |
| --- | --- |
| `pnpm tokens:check` | Tokens resolve in both themes; **21 colour pairs per theme** meet WCAG 2.2 AA; `--brand` is exactly `#ff3030` and the fill is the AA step; brand config matches the CSS; locale files have identical keys and placeholders; no copied Persian strings |
| `pnpm test:unit` | Date/calendar logic: Nowruz boundary, Jalali leap years, month lengths, grid alignment, Persian digits, month rollover |
| `pnpm test:integration` | Database and migration behaviour (unchanged by the redesign) |
| `pnpm ui:check` | **143 assertions** over both locales and 12 routes: status codes, server-rendered `lang`/`dir`, one `h1` + landmarks + skip link, no placeholder links, no unprefixed internal links, hreflang alternates, mobile menu, bottom nav, theme control, Jalali vs Gregorian output, 404 boundary, `#ff3030` in the shipped CSS, responsive and **non-repeated** local imagery, server-rendered discovery results, layout variety, no emoji, no untranslated English on Persian pages, no utility class the shipped stylesheet fails to define, the floating five-slot island in the required order, the raised brand home tab, non-interactive decorative strokes, the shared SVG loader, and the served brand mark |

`pnpm ui:check` needs a running production build:

```bash
pnpm build && node .output/server/index.mjs &
node scripts/ui-check.mjs
```

There is no headless browser in this environment, so the suite asserts the
server-rendered HTML and the shipped CSS rather than screenshots. Visual review is
done against the live preview; the checks are what must stay green.

## 7. Deliberately not built

No authentication, sessions, profiles, events persistence, communities,
messaging, notifications, API business logic, or product-domain tables. The sample
events and communities are presentational data with invented names; they are
replaced by real API data in the phase that owns events.
