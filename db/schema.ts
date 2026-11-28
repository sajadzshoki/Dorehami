/**
 * Database schema — Phase 1 has NO product entities (AC-P1 12).
 *
 * This file deliberately exports an empty schema object. Product tables
 * (users, events, communities, messages, ...) are Phase 3+ work and must be
 * added together with their domain migrations, never here.
 *
 * The only table in the database during Phase 1 is Drizzle's own migration
 * bookkeeping table (`drizzle.__drizzle_migrations`), created by the migrator.
 */
export const schema = {} as const
