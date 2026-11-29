# Internationalization & Dates — Dorehami

Status: Phase 0 policy. Libraries named are **Provisional pending Phase 1 version verification** (e.g. Nuxt i18n module compatibility with Nuxt 4).

## 1. Languages & routing

- Locales: `fa` (Persian, RTL) and `en` (English, LTR). Default locale: `fa`; a bare URL always opens Persian, and English is reached explicitly.
- **Shareable, language-aware routes:** every public page lives under `/fa/…` or `/en/…`; switching language navigates to the equivalent localized URL (redirect map for slugs, SEO §2). Non-prefixed URLs always redirect to the product default, `fa`; `en` is explicit.
- `<html lang dir>` set per locale on the server (no client-side flip flash); layouts use logical CSS properties (Tailwind `ms-/me-/ps-/pe-/start-/end-`) — layouts must never assume LTR.
- Copy is authored natively per language (BRAND §3). Authored content (event descriptions etc.) is stored in the author's language and shown as-is in both locales — no machine translation in MVP (D-08). UI chrome is fully translated; untranslated content is not hidden.

## 2. Dates, times, calendars

- **Storage:** UTC `timestamptz` everywhere. **Display:** converted to the event's timezone (default Provisional `Asia/Tehran`; events store an IANA timezone) and rendered in **Jalali for `fa`, Gregorian for `en`**, with a user setting to override calendar presentation (MVP scope item 27).
- Use `Intl.DateTimeFormat` with `fa-IR` / `en` calendars where platform support suffices; Phase 1 verifies Jalali correctness (incl. leap years) against a dedicated library if `Intl` proves insufficient, and records the choice in ADR-0009's validation note.
- Relative times ("in 3 days") localized; absolute date+time always shown for events (no ambiguity for registration decisions). Week start and digit shaping (Persian digits in fa UI) follow locale conventions via `Intl` — Provisional, validated in Phase 2 with native review.
- ICS export: UTC times with `DTSTAMP`, event timezone preserved via `VTIMEZONE`/UTC equivalence chosen in Phase 6 and tested against common calendar apps.

## 3. Numbers, formats, text

- Phone numbers: stored E.164; displayed localized; input accepts Persian/Arabic digits normalized server-side (validation tests required).
- Search `q` must handle Persian/Arabic character variants (ی/ي, ک/ك) — normalization in the search layer (ADR-0010).

## 4. Accessibility of i18n

Language switcher is a real navigable control with `hreflang` equivalents; mixed-direction content (e.g. English event title inside fa page) uses `dir="auto"` on user content containers; placeholders and validation errors localized (native copy, not literal translation).

## 5. Open items

D-09 default language/launch market · D-12 Persian typeface selection (Phase 2) · D-08 slug-per-locale vs single slug (Phase 2/3) · calendar override UX (Phase 2).

## 6. Phase 2 outcome (implemented and verified)

- **Routing:** `@nuxtjs/i18n` 10.7.0 with `strategy: 'prefix'`; `/fa/…` and
  `/en/…` always carry their language, a bare URL 302s to `fa` (the
  product default, independent of `Accept-Language`). The language switcher is
  a pair of real links (`hreflang`) to the equivalent page, verified for all
  nine routes by `pnpm ui:check`.
- **Direction:** `<html lang="fa-IR" dir="rtl">` / `lang="en-US" dir="ltr"` is
  emitted **server-side** (`app/plugins/i18n-head.ts`), so there is no
  client-side flip; layouts use logical properties only.
- **Dates:** `jalaali-js` (MIT) owns Jalali conversion and month lengths; `Intl`
  owns wording, weekday names, and digits. The calendar page therefore renders a
  Jalali month grid with Persian digits in `fa` and a Gregorian grid in `en`;
  Persian weeks start Saturday, English weeks Sunday. Unit tests pin the Nowruz
  boundary, 1403's leap-year Esfand, month lengths, rollover and grid alignment.
- **D-12 closed:** Vazirmatn (fa) + Inter (la), variable and self-hosted.
- **D-09 unchanged:** default locale stays `fa` as a provisional product decision;
  the switch mechanism is implemented, the launch-market choice is not a
  technical one.
- **D-08 unchanged:** slug policy belongs with content types (Phase 3+); nothing
  in the shell depends on it.
- **Calendar override UX (former open item):** the theme/language preferences
  page establishes the pattern for persisted display preferences; a
  calendar-system override is deliberately **not** exposed yet, because a user
  setting that only affects empty pages would be a dead control.
