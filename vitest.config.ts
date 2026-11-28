import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.ts'],
          environment: 'node',
          root,
        },
      },
      {
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          environment: 'node',
          root,
          // A disposable PostgreSQL cluster is started once per file; give the
          // suites room for initdb + migrations on slow CI runners.
          testTimeout: 120_000,
          hookTimeout: 120_000,
          fileParallelism: false,
          // Nitro auto-imports the h3 helpers the route modules use; the suite
          // installs those few globals before any route is imported.
          setupFiles: ['tests/integration/support/nuxt-globals.ts'],
        },
      },
    ],
  },
})
