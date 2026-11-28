import { defineConfig } from 'drizzle-kit'

/**
 * Drizzle Kit configuration (schema generation + migration checks).
 *
 * Migrations are *applied* by `scripts/db-migrate.ts` (drizzle-orm's migrator),
 * not by `drizzle-kit push`: the production path must be versioned, ordered and
 * recorded, so a failed migration never leaves the bookkeeping inconsistent
 * (ADR-0004, AC-P1 8).
 *
 * `DATABASE_URL` is read by drizzle-kit itself; it is never written here.
 */
export default defineConfig({
  dialect: 'postgresql',
  schema: './db/schema.ts',
  out: './db/migrations',
  strict: true,
  verbose: true,
  migrations: {
    table: '__drizzle_migrations',
    schema: 'drizzle',
  },
  dbCredentials: {
    url: process.env.DATABASE_URL ?? '',
  },
})
