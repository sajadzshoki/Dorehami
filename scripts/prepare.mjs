/**
 * `postinstall` hook.
 *
 * `nuxt prepare` generates `.nuxt/` types and must run after a normal install so
 * editors and `pnpm typecheck` work immediately. It must NOT run in the Docker
 * dependency stages, where only the manifests are present (no `nuxt.config.ts`),
 * and it must never run in production containers.
 *
 * Rules:
 *  - `NODE_ENV=production` → skip (production only serves the prebuilt output).
 *  - no `nuxt.config.ts` in the working directory → skip (manifest-only stage).
 *  - otherwise run and propagate a non-zero exit code.
 */
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const reasons = []
if (process.env.NODE_ENV === 'production') reasons.push('NODE_ENV=production')
if (!existsSync(new URL('../nuxt.config.ts', import.meta.url))) reasons.push('no nuxt.config.ts')

if (reasons.length > 0) {
  console.log(`[prepare] skipped nuxt prepare (${reasons.join(', ')})`)
  process.exit(0)
}

const result = spawnSync('nuxt', ['prepare'], { stdio: 'inherit', shell: true })
process.exit(result.status ?? 1)
