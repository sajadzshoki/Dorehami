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
import { and, eq, isNull } from 'drizzle-orm'
import { randomBytes } from 'node:crypto'
import type { Database } from '../utils/db'
import { isUniqueViolation } from '../utils/db'
import { organizerProfiles, userProfiles, users } from '../../db/schema'
import { apiError, validationFailed } from '../utils/errors'
import { record } from './audit'
import { notify } from './notifications'
import { slugifyAscii } from './events/slug'

export interface OrganizerProfileView {
  userId: string
  slug: string
  displayName: string
  bio: string | null
  trustLevel: 'new' | 'established'
  verificationStatus: 'unverified' | 'pending' | 'verified' | 'rejected'
  verificationRequestedAt: string | null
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
    verificationRequestedAt: row.verificationRequestedAt?.toISOString() ?? null,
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

export interface OrganizerProfileInput {
  displayName?: string | undefined
  bio?: string | null | undefined
}

/** Self-service profile edit; the public slug is immutable. */
export async function updateOrganizerProfile(
  db: Database,
  userId: string,
  input: OrganizerProfileInput,
  now: Date = new Date(),
): Promise<OrganizerProfileView> {
  const current = await requireOrganizer(db, userId)
  const displayName = input.displayName?.trim() ?? current.displayName
  if (displayName.length < 1 || displayName.length > 80) throw validationFailed({ displayName: 'invalid_length' })
  const bio = input.bio === undefined ? current.bio : input.bio?.trim() || null
  if (bio && bio.length > 500) throw validationFailed({ bio: 'too_long' })

  await db
    .update(organizerProfiles)
    .set({ displayName, bio, updatedAt: now })
    .where(eq(organizerProfiles.userId, userId))
  await record(db, {
    actorUserId: userId,
    action: 'organizer.profile_updated',
    targetType: 'organizer',
    targetId: userId,
    metadata: { fields: Object.keys(input).join(',') || null },
  })
  const updated = await getOrganizerProfile(db, userId)
  if (!updated) throw apiError(404, 'NOT_FOUND')
  return updated
}

/** Ask for a human verification decision. Idempotent while already pending. */
export async function requestOrganizerVerification(
  db: Database,
  userId: string,
  now: Date = new Date(),
): Promise<OrganizerProfileView> {
  const current = await requireOrganizer(db, userId)
  if (current.verificationStatus === 'verified') return current
  if (current.verificationStatus === 'pending') return current
  await db
    .update(organizerProfiles)
    .set({
      verificationStatus: 'pending',
      verificationRequestedAt: now,
      verificationReviewedAt: null,
      verificationReviewedBy: null,
      verificationNote: null,
      updatedAt: now,
    })
    .where(eq(organizerProfiles.userId, userId))
  await record(db, {
    actorUserId: userId,
    action: 'organizer.verification_requested',
    targetType: 'organizer',
    targetId: userId,
  })
  const updated = await getOrganizerProfile(db, userId)
  if (!updated) throw apiError(404, 'NOT_FOUND')
  return updated
}

/** Admin decision. `verify` and `reject` both end outside `pending`. */
export async function setOrganizerVerification(
  db: Database,
  adminUserId: string,
  userId: string,
  decision: 'verify' | 'reject',
  note: string | null,
  now: Date = new Date(),
): Promise<OrganizerProfileView> {
  return db.transaction(async (tx) => {
    const rows = await tx.select().from(organizerProfiles).where(eq(organizerProfiles.userId, userId)).limit(1)
    const row = rows[0]
    if (!row) throw apiError(404, 'NOT_FOUND')
    if (row.verificationStatus !== 'pending' && row.verificationStatus !== 'unverified') {
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'not_pending_verification' })
    }
    const status = decision === 'verify' ? 'verified' : 'rejected'
    await tx
      .update(organizerProfiles)
      .set({
        verificationStatus: status,
        verificationReviewedAt: now,
        verificationReviewedBy: adminUserId,
        verificationNote: note?.trim() || null,
        updatedAt: now,
      })
      .where(eq(organizerProfiles.userId, userId))
    await record(tx, {
      actorUserId: adminUserId,
      action: decision === 'verify' ? 'organizer.verified' : 'organizer.rejected',
      targetType: 'organizer',
      targetId: userId,
      metadata: { status },
    })
    await notify(tx, [
      {
        userId,
        type: 'organizer.verification_decided',
        payload: { status },
        linkPath: '/organizer/profile',
      },
    ])
    const updated = await getOrganizerProfile(tx, userId)
    if (!updated) throw apiError(404, 'NOT_FOUND')
    return updated
  })
}

/** Admin trust promotion/demotion. Event review reads this value on publish. */
export async function setOrganizerTrust(
  db: Database,
  adminUserId: string,
  userId: string,
  trustLevel: 'new' | 'established',
  now: Date = new Date(),
): Promise<void> {
  const rows = await db
    .update(organizerProfiles)
    .set({ trustLevel, updatedAt: now })
    .where(eq(organizerProfiles.userId, userId))
    .returning({ userId: organizerProfiles.userId })
  if (rows.length === 0) throw apiError(404, 'NOT_FOUND')
  await record(db, {
    actorUserId: adminUserId,
    action: 'organizer.trust_changed',
    targetType: 'organizer',
    targetId: userId,
    metadata: { trustLevel },
  })
}

/** Capability suspension does not touch the account or cancel their events. */
export async function suspendOrganizerCapability(
  db: Database,
  adminUserId: string,
  userId: string,
  reason: string,
  now: Date = new Date(),
): Promise<void> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .update(organizerProfiles)
      .set({ suspendedAt: now, suspendedReason: reason.trim().slice(0, 500), updatedAt: now })
      .where(and(eq(organizerProfiles.userId, userId), isNull(organizerProfiles.suspendedAt)))
      .returning({ userId: organizerProfiles.userId })
    if (rows.length === 0) {
      const exists = await tx
        .select({ userId: organizerProfiles.userId, suspendedAt: organizerProfiles.suspendedAt })
        .from(organizerProfiles)
        .where(eq(organizerProfiles.userId, userId))
        .limit(1)
      if (!exists[0]) throw apiError(404, 'NOT_FOUND')
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'already_suspended' })
    }
    await record(tx, {
      actorUserId: adminUserId,
      action: 'organizer.suspended',
      targetType: 'organizer',
      targetId: userId,
    })
    await notify(tx, [{ userId, type: 'organizer.suspended', payload: {}, linkPath: '/organizer' }])
  })
}

export async function restoreOrganizerCapability(
  db: Database,
  adminUserId: string,
  userId: string,
  now: Date = new Date(),
): Promise<void> {
  const rows = await db
    .update(organizerProfiles)
    .set({ suspendedAt: null, suspendedReason: null, updatedAt: now })
    .where(eq(organizerProfiles.userId, userId))
    .returning({ userId: organizerProfiles.userId, suspendedAt: organizerProfiles.suspendedAt })
  if (rows.length === 0) throw apiError(404, 'NOT_FOUND')
  await record(db, {
    actorUserId: adminUserId,
    action: 'organizer.restored',
    targetType: 'organizer',
    targetId: userId,
  })
}
