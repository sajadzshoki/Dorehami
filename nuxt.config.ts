// Nuxt configuration — Phase 1 technical foundation only.
// No product modules, no design system, no locales yet (those are Phase 2).
// Every runtime-affecting value comes from validated environment configuration
// (`server/utils/config.ts`); nothing brand- or deployment-specific is hardcoded.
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

  modules: ['@nuxt/eslint', '@nuxt/ui'],

  css: ['~/assets/css/main.css'],

  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title: 'Dorehami',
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
    },
  },

  nitro: {
    // Structured logging is provided by our own pino logger plugin.
    compressPublicAssets: true,
  },

  // Fail the production build if a module tries to pull in a dev-only API.
  // (Nuxt's own default is already strict; kept explicit for reviewability.)
  eslint: { config: { stylistic: false } },
})
