/**
 * Explicit system settings (ERD §2, FR-ADMIN). Nothing here is a secret.
 *
 * The registry is the allow-list: an unknown key is rejected before any write,
 * the stored JSON must match the declared type, and every change is audited by
 * key and value only (no request bodies). Secrets stay in environment variables.
 */
import { asc, eq } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import { systemSettings, userProfiles, users } from '../../../db/schema'
import { apiError, validationFailed } from '../../utils/errors'
import { record } from '../audit'
import type { AdminSettingRow } from './types'

export const SETTING_DEFINITIONS = {
  'review.events_require_review': {
    type: 'boolean',
    default: false,
    description: 'When true, every event submission waits for admin review, even for established organizers.',
  },
  'review.communities_require_review': {
    type: 'boolean',
    default: false,
    description: 'When true, every community publication waits for admin review.',
  },
} as const

export type SettingKey = keyof typeof SETTING_DEFINITIONS

export const SETTING_KEYS = Object.keys(SETTING_DEFINITIONS) as SettingKey[]

export function isSettingKey(value: string): value is SettingKey {
  return Object.hasOwn(SETTING_DEFINITIONS, value)
}

function isBooleanKey(key: SettingKey): boolean {
  return SETTING_DEFINITIONS[key].type === 'boolean'
}

/** Read one setting without creating a row; absence means the documented default. */
export async function getBooleanSetting(db: Database, key: SettingKey): Promise<boolean> {
  const rows = await db
    .select({ value: systemSettings.value })
    .from(systemSettings)
    .where(eq(systemSettings.key, key))
    .limit(1)
  const value = rows[0]?.value
  return typeof value === 'boolean' ? value : Boolean(SETTING_DEFINITIONS[key].default)
}

export async function listSettings(db: Database): Promise<AdminSettingRow[]> {
  const rows = await db
    .select({
      key: systemSettings.key,
      value: systemSettings.value,
      updatedAt: systemSettings.updatedAt,
      updatedBy: systemSettings.updatedBy,
      displayName: userProfiles.displayName,
    })
    .from(systemSettings)
    .leftJoin(users, eq(users.id, systemSettings.updatedBy))
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .orderBy(asc(systemSettings.key))
  const byKey = new Map(rows.map((row) => [row.key, row]))
  return SETTING_KEYS.map((key) => {
    const row = byKey.get(key)
    return {
      key,
      value: row?.value ?? SETTING_DEFINITIONS[key].default,
      updatedAt: row?.updatedAt?.toISOString() ?? null,
      updatedBy: row?.updatedBy ? { userId: row.updatedBy, displayName: row.displayName ?? '' } : null,
    }
  })
}

export async function updateSetting(
  db: Database,
  adminUserId: string,
  key: string,
  value: unknown,
): Promise<AdminSettingRow> {
  if (!isSettingKey(key)) throw validationFailed({ key: 'unknown_setting' })
  if (isBooleanKey(key) && typeof value !== 'boolean') throw validationFailed({ value: 'boolean_required' })
  if (!isBooleanKey(key) && typeof value !== 'string' && typeof value !== 'number') {
    throw validationFailed({ value: 'invalid_type' })
  }

  const before = await getBooleanSetting(db, key)
  await db
    .insert(systemSettings)
    .values({ key, value: value as boolean, updatedBy: adminUserId, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: systemSettings.key,
      set: { value: value as boolean, updatedBy: adminUserId, updatedAt: new Date() },
    })

  await record(db, {
    actorUserId: adminUserId,
    action: 'admin.setting_updated',
    targetType: 'system_setting',
    targetId: key,
    metadata: { key, previous: before, next: value as boolean },
  })

  const rows = await listSettings(db)
  const updated = rows.find((row) => row.key === key)
  if (!updated) throw apiError(500, 'INTERNAL')
  return updated
}
