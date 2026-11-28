/**
 * Catalog lookups (cities, categories).
 *
 * The API speaks **slugs**, the database speaks ids. A client never sends an id
 * it could have invented, and the translation happens here so every endpoint
 * agrees on unknown-slug behaviour (`VALIDATION_FAILED`, not a silent fallback).
 */
import { and, eq } from 'drizzle-orm'
import type { Database } from '../utils/db'
import { categories, cities } from '../../db/schema'

export interface CatalogEntry {
  id: string
  slug: string
  nameFa: string
  nameEn: string
}

export interface CityEntry extends CatalogEntry {
  province: string | null
}

export async function listCities(db: Database): Promise<CityEntry[]> {
  const rows = await db
    .select({
      id: cities.id,
      slug: cities.slug,
      nameFa: cities.nameFa,
      nameEn: cities.nameEn,
      province: cities.province,
    })
    .from(cities)
    .where(eq(cities.isActive, true))
    .orderBy(cities.sortOrder, cities.slug)
  return rows
}

export async function listCategories(db: Database): Promise<CatalogEntry[]> {
  return db
    .select({ id: categories.id, slug: categories.slug, nameFa: categories.nameFa, nameEn: categories.nameEn })
    .from(categories)
    .where(eq(categories.isActive, true))
    .orderBy(categories.sortOrder, categories.slug)
}

/**
 * Resolve slugs to ids. Throws `null` for an unknown or inactive slug so the
 * caller can produce a field-level validation error rather than a 500.
 */
export async function resolveCategoryIds(db: Database, slugs: string[]): Promise<Map<string, string> | null> {
  if (slugs.length === 0) return new Map()
  const rows = await db
    .select({ id: categories.id, slug: categories.slug })
    .from(categories)
    .where(and(eq(categories.isActive, true)))
  const known = new Map(rows.map((row) => [row.slug, row.id]))
  const resolved = new Map<string, string>()
  for (const slug of slugs) {
    const id = known.get(slug)
    if (!id) return null
    resolved.set(slug, id)
  }
  return resolved
}

export async function resolveCityId(db: Database, slug: string | null): Promise<string | null | undefined> {
  if (slug === null) return null
  const rows = await db
    .select({ id: cities.id })
    .from(cities)
    .where(and(eq(cities.slug, slug), eq(cities.isActive, true)))
    .limit(1)
  return rows[0]?.id
}
