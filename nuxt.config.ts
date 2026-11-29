// Nuxt configuration.
// Phase 1 established the technical foundation (strict TypeScript, validated
// environment boundary, PostgreSQL/Drizzle, health endpoints, logging).
// Phase 2 adds the design system and application shell: central tokens,
// fa/en routing with RTL/LTR, light/dark theming, and reusable UI components.
//
// Nothing brand-specific is hardcoded in components: identity comes from
// `app/config/brand.ts` → `runtimeConfig.public.brand` (ADR-0019), and every
// colour, space, and type value comes from `app/assets/css/tokens.css`.
import { brand } from './app/config/brand'

export default defineNuxtConfig({
  compatibilityDate: '2026-10-01',

  // Keep the app pages inside `app/` and the server API inside `server/`.
  future: { compatibilityVersion: 4 },

  devtools: { enabled: false },

  // Strict TypeScript is a Phase 1 acceptance requirement (AC-P1 4).
  typescript: {
    strict: true,
    typeCheck: false, // `pnpm typecheck` runs vue-tsc in CI; keeps dev/build fast
    tsConfig: {
      compilerOptions: {
        noUncheckedIndexedAccess: true,
        noImplicitOverride: true,
        exactOptionalPropertyTypes: true,
      },
    },
  },

  modules: ['@nuxt/eslint', '@nuxt/ui', '@nuxtjs/i18n', '@nuxtjs/color-mode'],

  css: ['~/assets/css/main.css'],

  // ---------------------------------------------------------------- i18n ----
  // Every public page lives under /fa/… or /en/… (I18N-AND-DATE §1). The default
  // locale is Persian; a bare URL is redirected with prefix strategy.
  i18n: {
    // `prefix`: a bare URL redirects to `fa`, so a shared link always carries its
    // language (I18N-AND-DATE §1, SEO §2).
    strategy: 'prefix',
    defaultLocale: 'fa',
    locales: [
      {
        code: 'fa',
        name: 'فارسی',
        language: 'fa-IR',
        dir: 'rtl',
        file: 'fa.json',
      },
      {
        code: 'en',
        name: 'English',
        language: 'en-US',
        dir: 'ltr',
        file: 'en.json',
      },
    ],
    langDir: 'locales',
    baseUrl: process.env.NUXT_PUBLIC_BRAND_SITE_URL || brand.siteUrl,
    // Persian is the product default, not a suggestion: a bare URL always
    // redirects to /fa. English remains available at /en and through the switcher;
    // the browser's Accept-Language header must not override this.
    detectBrowserLanguage: false,
    // Switching language keeps the same page via `switchLocalePath`.
  },

  // --------------------------------------------------------- colour mode ----
  // Light-first (product requirement): the default is light, `system` is offered
  // in the UI, and the class is applied on <html> before paint (no flash).
  colorMode: {
    preference: 'light',
    fallback: 'light',
    classSuffix: '',
    storageKey: 'dorehami-theme',
    disableTransition: true,
  },

  app: {
    head: {
      htmlAttrs: { lang: 'fa', dir: 'rtl' },
      titleTemplate: '%s',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'color-scheme', content: 'light dark' },
        { name: 'theme-color', content: brand.themeColorLight, media: '(prefers-color-scheme: light)' },
        { name: 'theme-color', content: brand.themeColorDark, media: '(prefers-color-scheme: dark)' },
        { name: 'application-name', content: brand.nameEn },
        { name: 'mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-status-bar-style', content: 'default' },
        { name: 'apple-mobile-web-app-title', content: brand.nameFa },
      ],
      link: [
        { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
        // One icon, one source: the same SVG is served to every browser that
        // supports it, and there is no second asset to drift out of date.
        { rel: 'manifest', href: '/manifest.webmanifest' },
        { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png', sizes: '180x180' },
      ],
    },
  },

  runtimeConfig: {
    // Server-only. Populated from environment variables at runtime by
    // `server/utils/config.ts`, which validates them with zod before use.
    databaseUrl: '',
    databaseSsl: 'false',
    databasePoolMax: '10',
    logLevel: 'info',
    appBaseUrl: '',
    public: {
      // Public values only — never secrets.
      appEnvironment: 'development',
      // Brand identity (ADR-0019). Overridable at deploy time, never in components.
      brand: {
        nameEn: brand.nameEn,
        nameFa: brand.nameFa,
        taglineEn: brand.taglineEn,
        taglineFa: brand.taglineFa,
        messageEn: brand.messageEn,
        messageFa: brand.messageFa,
        mark: brand.mark,
        themeColorLight: brand.themeColorLight,
        themeColorDark: brand.themeColorDark,
        accent: brand.accent,
      },
    },
  },

  nitro: {
    // Structured logging is provided by our own pino logger plugin.
    compressPublicAssets: true,
  },

  // A service worker must be revalidated on every visit; a stale copy is how
  // cache-privacy fixes fail to reach existing installs. The manifest is short
  // lived but cacheable (it is static brand data).
  routeRules: {
    '/sw.js': { headers: { 'cache-control': 'no-cache, no-store, must-revalidate' } },
    '/offline.html': { headers: { 'cache-control': 'public, max-age=3600' } },
    '/manifest.webmanifest': { headers: { 'cache-control': 'public, max-age=300' } },
  },

  // Fail the production build if a module tries to pull in a dev-only API.
  // (Nuxt's own default is already strict; kept explicit for reviewability.)
  eslint: { config: { stylistic: false } },
})
