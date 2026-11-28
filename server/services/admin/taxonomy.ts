/**
 * Category and city taxonomy (FR-ADMIN, J6). Rows are referenced by events and
 * communities, so they are deactivated rather than deleted. No destructive path
 * exists here, and every change is audited.
 */
import { asc, eq, sql } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import { categories, cities, communities, eventCategories, events } from '../../../db/schema'
import { apiError, validationFailed } from '../../utils/errors'
import { isUniqueViolation } from '../../utils/db'
import { record } from '../audit'
import type { TaxonomyRow } from './types'

export interface TaxonomyInput {
  slug: string
  nameFa: string
  nameEn: string
  province?: string | null | undefined
  isActive?: boolean | undefined
  sortOrder?: number | undefined
}

export interface TaxonomyUpdate {
  nameFa?: string | undefined
  nameEn?: string | undefined
  province?: string | null | undefined
  isActive?: boolean | undefined
  sortOrder?: number | undefined
}

function validate(input: TaxonomyInput): void {
  const fields: Record<string, string> = {}
  if (!/^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])$/.test(input.slug)) fields.slug = 'invalid_slug'
  if (input.nameFa.trim().length < 1 || input.nameFa.trim().length > 80) fields.nameFa = 'invalid_length'
  if (input.nameEn.trim().length < 1 || input.nameEn.trim().length > 80) fields.nameEn = 'invalid_length'
  if (input.province && input.province.length > 80) fields.province = 'too_long'
  if (input.sortOrder !== undefined && (!Number.isInteger(input.sortOrder) || input.sortOrder < 0)) {
    fields.sortOrder = 'invalid_order'
  }
  if (Object.keys(fields).length) throw validationFailed(fields)
}

export async function listCategories(db: Database): Promise<TaxonomyRow[]> {
  const rows = await db
    .select({
      id: categories.id,
      slug: categories.slug,
      nameFa: categories.nameFa,
      nameEn: categories.nameEn,
      isActive: categories.isActive,
      sortOrder: categories.sortOrder,
      usageCount: sql<number>`
        (select count(*) from ${eventCategories} where ${eventCategories.categoryId} = ${categories.id})
      `.mapWith(Number),
    })
    .from(categories)
    .orderBy(asc(categories.sortOrder), asc(categories.slug))
  return rows.map((row) => ({ ...row, province: null }))
}

export async function listCities(db: Database): Promise<TaxonomyRow[]> {
  const rows = await db
    .select({
      id: cities.id,
      slug: cities.slug,
      nameFa: cities.nameFa,
      nameEn: cities.nameEn,
      province: cities.province,
      isActive: cities.isActive,
      sortOrder: cities.sortOrder,
      usageCount: sql<number>`
        (select count(*) from ${events} where ${events.cityId} = ${cities.id})
        + (select count(*) from ${communities} where ${communities.cityId} = ${cities.id})
      `.mapWith(Number),
    })
    .from(cities)
    .orderBy(asc(cities.sortOrder), asc(cities.slug))
  return rows
}

export async function createCategory(db: Database, adminId: string, input: TaxonomyInput): Promise<TaxonomyRow> {
  validate(input)
  let row
  try {
    row = (
      await db
        .insert(categories)
        .values({
          slug: input.slug,
          nameFa: input.nameFa.trim(),
          nameEn: input.nameEn.trim(),
          isActive: input.isActive ?? true,
          sortOrder: input.sortOrder ?? 0,
        })
        .returning()
    )[0]
  } catch (error) {
    if (isUniqueViolation(error, 'categories_slug_unique')) throw validationFailed({ slug: 'slug_taken' })
    throw error
  }
  if (!row) throw apiError(500, 'INTERNAL')
  await record(db, {
    actorUserId: adminId,
    action: 'admin.category_created',
    targetType: 'category',
    targetId: row.id,
    metadata: { slug: row.slug },
  })
  return { ...row, province: null, usageCount: 0 }
}

export async function updateCategory(
  db: Database,
  adminId: string,
  id: string,
  input: TaxonomyUpdate,
): Promise<TaxonomyRow> {
  const patch: Record<string, string | boolean | number> = {}
  if (input.nameFa !== undefined) {
    if (!input.nameFa.trim() || input.nameFa.trim().length > 80) throw validationFailed({ nameFa: 'invalid_length' })
    patch.nameFa = input.nameFa.trim()
  }
  if (input.nameEn !== undefined) {
    if (!input.nameEn.trim() || input.nameEn.trim().length > 80) throw validationFailed({ nameEn: 'invalid_length' })
    patch.nameEn = input.nameEn.trim()
  }
  if (input.sortOrder !== undefined) {
    if (!Number.isInteger(input.sortOrder) || input.sortOrder < 0)
      throw validationFailed({ sortOrder: 'invalid_order' })
    patch.sortOrder = input.sortOrder
  }
  if (input.isActive !== undefined) patch.isActive = input.isActive
  if (Object.keys(patch).length === 0) throw validationFailed({ body: 'empty' })
  const rows = await db.update(categories).set(patch).where(eq(categories.id, id)).returning()
  const row = rows[0]
  if (!row) throw apiError(404, 'NOT_FOUND')
  await record(db, {
    actorUserId: adminId,
    action: 'admin.category_updated',
    targetType: 'category',
    targetId: id,
    metadata: { fields: Object.keys(patch).join(',') },
  })
  return { ...row, province: null, usageCount: 0 }
}

export async function createCity(db: Database, adminId: string, input: TaxonomyInput): Promise<TaxonomyRow> {
  validate(input)
  let row
  try {
    row = (
      await db
        .insert(cities)
        .values({
          slug: input.slug,
          nameFa: input.nameFa.trim(),
          nameEn: input.nameEn.trim(),
          province: input.province?.trim() || null,
          isActive: input.isActive ?? true,
          sortOrder: input.sortOrder ?? 0,
        })
        .returning()
    )[0]
  } catch (error) {
    if (isUniqueViolation(error, 'cities_slug_unique')) throw validationFailed({ slug: 'slug_taken' })
    throw error
  }
  if (!row) throw apiError(500, 'INTERNAL')
  await record(db, {
    actorUserId: adminId,
    action: 'admin.city_created',
    targetType: 'city',
    targetId: row.id,
    metadata: { slug: row.slug },
  })
  return { ...row, usageCount: 0 }
}

export async function updateCity(
  db: Database,
  adminId: string,
  id: string,
  input: TaxonomyUpdate,
): Promise<TaxonomyRow> {
  const patch: Record<string, string | boolean | number | null> = {}
  if (input.nameFa !== undefined) {
    if (!input.nameFa.trim() || input.nameFa.trim().length > 80) throw validationFailed({ nameFa: 'invalid_length' })
    patch.nameFa = input.nameFa.trim()
  }
  if (input.nameEn !== undefined) {
    if (!input.nameEn.trim() || input.nameEn.trim().length > 80) throw validationFailed({ nameEn: 'invalid_length' })
    patch.nameEn = input.nameEn.trim()
  }
  if (input.province !== undefined) {
    if (input.province && input.province.length > 80) throw validationFailed({ province: 'too_long' })
    patch.province = input.province?.trim() || null
  }
  if (input.sortOrder !== undefined) {
    if (!Number.isInteger(input.sortOrder) || input.sortOrder < 0)
      throw validationFailed({ sortOrder: 'invalid_order' })
    patch.sortOrder = input.sortOrder
  }
  if (input.isActive !== undefined) patch.isActive = input.isActive
  if (Object.keys(patch).length === 0) throw validationFailed({ body: 'empty' })
  const rows = await db.update(cities).set(patch).where(eq(cities.id, id)).returning()
  const row = rows[0]
  if (!row) throw apiError(404, 'NOT_FOUND')
  await record(db, {
    actorUserId: adminId,
    action: 'admin.city_updated',
    targetType: 'city',
    targetId: id,
    metadata: { fields: Object.keys(patch).join(',') },
  })
  return { ...row, usageCount: 0 }
}
