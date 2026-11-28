// Brand identity — the *only* place where the product's names, tagline, and
// identity colours are written down (ADR-0019). UI components read these through
// `runtimeConfig.public.brand` (see `app/composables/useBrand.ts`); a rename or a
// re-skin is a configuration change, never a component edit.
//
// Values can be overridden at runtime with NUXT_PUBLIC_BRAND_* environment
// variables without rebuilding, except for the palette (a re-skin changes the
// token file, which is a deliberate, reviewed design change).
export interface BrandConfig {
  /** Latin product name. */
  nameEn: string
  /** Persian product name. */
  nameFa: string
  taglineEn: string
  taglineFa: string
  /** Short message used on the home hero; Persian is authored natively. */
  messageEn: string
  messageFa: string
  /** Initials-free wordmark text is derived from the name; this is the mark glyph. */
  mark: string
  /**
   * Identity colours that must exist outside CSS: the browser chrome colour per
   * theme, and the accent as a raw hex for e-mail/PWA consumers.
   * They mirror `--surface-canvas` / `--accent` in tokens.css; `pnpm tokens:check`
   * asserts the values match so a re-skin cannot drift between the two.
   */
  themeColorLight: string
  themeColorDark: string
  accent: string
  /** Canonical site origin, overridden by APP_BASE_URL at deploy time. */
  siteUrl: string
}

export const brand: BrandConfig = {
  nameEn: 'Dorehami',
  nameFa: 'دورهمی',
  taglineEn: 'Discover together.',
  taglineFa: 'چیزهای تازه، آدم‌های تازه، دورهم.',
  messageEn: 'Find events worth leaving the house for, and the people you will meet there.',
  messageFa: 'رویدادهایی که ارزش بیرون‌رفتن دارند، و آدم‌هایی که آنجا می‌بینی.',
  mark: 'دو',
  themeColorLight: '#f7f4ed',
  themeColorDark: '#141917',
  accent: '#a8451f',
  siteUrl: 'http://localhost:3000',
}
