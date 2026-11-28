/**
 * Organizer capability (DOMAIN-MODEL §2, ADR-0006).
 *
 * Capability is self-service but requires a phone-verified account. This build
 * grants it immediately to such an account (`established`, `verified`), which is
 * the provisional D-04 policy: verified phone, no upheld reports. The `new`
 * trust level still exists and is honoured everywhere (events then enter
 * `pending_review`), so a stricter policy can be switched on without a schema
 * change or a code path rewrite.
 */
import { eq } from 'drizzle-orm'
import { randomBytes } from 'node:crypto'
import type { Database } from '../utils/db'
import { isUniqueViolation } from '../utils/db'
import { organizerProfiles, userProfiles, users } from '../../db/schema'
import { apiError, validationFailed } from '../utils/errors'
import { record } from './audit'
import { slugifyAscii } from './events/slug'

export interface OrganizerProfileView {
  userId: string
  slug: string
  displayName: string
  bio: string | null
  trustLevel: 'new' | 'established'
  verificationStatus: 'unverified' | 'pending' | 'verified' | 'rejected'
  suspended: boolean
  createdAt: string
}

export async function getOrganizerProfile(db: Database, userId: string): Promise<OrganizerProfileView | null> {
  const rows = await db.select().from(organizerProfiles).where(eq(organizerProfiles.userId, userId)).limit(1)
  const row = rows[0]
  if (!row) return null
  return {
    userId: row.userId,
    slug: row.pageSlug,
    displayName: row.displayName,
    bio: row.bio,
    trustLevel: row.trustLevel,
    verificationStatus: row.verificationStatus,
    suspended: Boolean(row.suspendedAt),
    createdAt: row.createdAt.toISOString(),
  }
}

export async function requireOrganizer(db: Database, userId: string): Promise<OrganizerProfileView> {
  const profile = await getOrganizerProfile(db, userId)
  if (!profile) throw apiError(403, 'FORBIDDEN', { reason: 'organizer_capability_required' })
  if (profile.suspended) throw apiError(403, 'ORGANIZER_SUSPENDED')
  return profile
}

/**
 * Activate the capability. Idempotent: a second call returns the existing
 * profile instead of creating a second organizer page or resetting trust.
 */
export async function activateOrganizer(
  db: Database,
  userId: string,
  input: { displayName?: string; bio?: string | null; slug?: string },
  now: Date = new Date(),
): Promise<OrganizerProfileView> {
  const existing = await getOrganizerProfile(db, userId)
  if (existing) return existing

  const user = await db
    .select({ phone: users.phone, status: users.status, onboardedAt: users.onboardedAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  const row = user[0]
  if (!row || row.status !== 'active') throw apiError(403, 'FORBIDDEN')
  // The capability rests on a verified phone (OTP), which every active account
  // in this build has; an account without one cannot become an organizer.
  if (!row.phone) throw apiError(403, 'FORBIDDEN', { reason: 'phone_not_verified' })

  const ownProfile = await db
    .select({ displayName: userProfiles.displayName })
    .from(userProfiles)
    .where(eq(userProfiles.userId, userId))
    .limit(1)
  const displayName = (input.displayName ?? ownProfile[0]?.displayName ?? '').trim()
  if (displayName.length < 1 || displayName.length > 80) throw validationFailed({ displayName: 'required' })

  const slug = input.slug ?? `${slugifyAscii(displayName) || 'organizer'}-${randomBytes(3).toString('hex')}`
  if (!/^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])$/.test(slug)) throw validationFailed({ slug: 'invalid_slug' })

  try {
    await db.insert(organizerProfiles).values({
      userId,
      pageSlug: slug,
      displayName,
      bio: input.bio ?? null,
      trustLevel: 'established',
      verificationStatus: 'verified',
      createdAt: now,
      updatedAt: now,
    })
  } catch (error) {
    if (isUniqueViolation(error, 'organizer_profiles_page_slug_unique')) throw validationFailed({ slug: 'slug_taken' })
    throw error
  }

  await record(db, {
    actorUserId: userId,
    action: 'organizer.activated',
    targetType: 'organizer',
    targetId: userId,
    metadata: { trustLevel: 'established' },
  })

  const created = await getOrganizerProfile(db, userId)
  if (!created) throw new Error('organizer profile insert returned no row')
  return created
}
