/**
 * Profile, interests, onboarding, privacy and account lifecycle.
 *
 * Authorization rule that shapes this file: **every function takes the acting
 * user id from the server-side session, never from the request body.** The only
 * way to address another user is `getPublicProfile`, which returns a deliberately
 * narrow shape and returns `404`-equivalent `null` when that person's
 * `profile_visibility` says "no". There is no `update(userId)` anywhere.
 */
import { and, eq, sql } from 'drizzle-orm'
import { asDatabase, type Database } from '../../utils/db'
import { categories, cities, organizerProfiles, sessions, userInterests, userProfiles, users } from '../../../db/schema'
import { apiError, validationFailed } from '../../utils/errors'
import { resolveCategoryIds, resolveCityId } from '../catalog'
import { randomUUID } from 'node:crypto'
import { verifyPassword, hashPassword } from '../../utils/crypto'
import { normalizePhone } from './phone'
import { cancelFutureRegistrationsForAccount } from '../events/account-cancellation'
import { revokeAllPushSubscriptions } from '../push/subscriptions'
import type { PublicProfile, SelfUser } from './types'

type Visibility = 'public' | 'participants-only' | 'hidden'

/**
 * A valid scrypt hash of a random value, never a usable password. It exists so
 * an unknown phone, a phone without a password and a suspended account pay the
 * same KDF cost as a wrong password; otherwise response time reveals which of
 * those the caller hit.
 */
const TIMING_DUMMY_HASH =
  'scrypt$32768$8$1$4c85054901376bc17797f566af9ea148$642fdf8278af2d20166982bffba39d9acd260a83957e452c6cadaa2a9c25a31e5e85b261d0587ee48bf705f57daa86036dce27d42fcb6b36939de1b2ea8249b5'

/**
 * Load the full private view of the acting user.
 *
 * The phone is included because this is only ever the owner's own record.
 */
export async function getSelf(db: Database, userId: string): Promise<SelfUser> {
  const rows = await db
    .select({
      id: users.id,
      phone: users.phone,
      status: users.status,
      onboardedAt: users.onboardedAt,
      hasPassword: users.passwordHash,
      isPlatformAdmin: users.isPlatformAdmin,
      createdAt: users.createdAt,
      displayName: userProfiles.displayName,
      bio: userProfiles.bio,
      localePref: userProfiles.localePref,
      profileVisibility: userProfiles.profileVisibility,
      attendeeListVisibility: userProfiles.attendeeListVisibility,
      cityId: cities.id,
      citySlug: cities.slug,
      cityNameFa: cities.nameFa,
      cityNameEn: cities.nameEn,
    })
    .from(users)
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .leftJoin(cities, eq(cities.id, userProfiles.cityId))
    .where(eq(users.id, userId))
    .limit(1)

  const row = rows[0]
  if (!row) throw apiError(401, 'UNAUTHENTICATED')
  if (row.status !== 'active')
    throw apiError(403, row.status === 'suspended' ? 'ACCOUNT_SUSPENDED' : 'ACCOUNT_DELETION_PENDING')

  const interests = await db
    .select({ slug: categories.slug })
    .from(userInterests)
    .innerJoin(categories, eq(categories.id, userInterests.categoryId))
    .where(eq(userInterests.userId, userId))
    .orderBy(categories.sortOrder)

  return {
    id: row.id,
    phone: row.phone,
    displayName: row.displayName ?? '',
    bio: row.bio,
    city:
      row.cityId && row.citySlug
        ? { id: row.cityId, slug: row.citySlug, nameFa: row.cityNameFa ?? '', nameEn: row.cityNameEn ?? '' }
        : null,
    locale: row.localePref === 'en' ? 'en' : 'fa',
    interests: interests.map((entry) => entry.slug),
    profileVisibility: row.profileVisibility ?? 'participants-only',
    attendeeListVisibility: row.attendeeListVisibility ?? 'participants-only',
    onboarded: Boolean(row.onboardedAt),
    hasPassword: Boolean(row.hasPassword),
    isPlatformAdmin: row.isPlatformAdmin,
    createdAt: row.createdAt.toISOString(),
  }
}

/** Case/space-insensitive duplicate check; the message key is what reaches the UI. */
async function assertDisplayNameAvailable(db: Database, name: string, userId: string): Promise<void> {
  const rows = await db
    .select({ id: userProfiles.userId })
    .from(userProfiles)
    .where(and(sql`lower(${userProfiles.displayName}) = lower(${name})`, sql`${userProfiles.userId} <> ${userId}`))
    .limit(1)
  if (rows[0]) throw validationFailed({ displayName: 'display_name_taken' })
}

async function ensureProfileRow(db: Database, userId: string, now: Date): Promise<void> {
  await db
    .insert(userProfiles)
    .values({ userId, displayName: '', localePref: 'fa', createdAt: now, updatedAt: now })
    .onConflictDoNothing({ target: userProfiles.userId })
}

export interface ProfileUpdate {
  displayName?: string
  bio?: string | null
  /** Slug, or `null` to clear. */
  city?: string | null
  locale?: 'fa' | 'en'
}

export async function updateProfile(
  db: Database,
  userId: string,
  update: ProfileUpdate,
  now: Date = new Date(),
): Promise<SelfUser> {
  await ensureProfileRow(db, userId, now)

  const values: Partial<typeof userProfiles.$inferInsert> = { updatedAt: now }
  if (update.displayName !== undefined) {
    await assertDisplayNameAvailable(db, update.displayName, userId)
    values.displayName = update.displayName
  }
  if (update.bio !== undefined) values.bio = update.bio
  if (update.locale !== undefined) values.localePref = update.locale
  if (update.city !== undefined) {
    const cityId = await resolveCityId(db, update.city)
    if (cityId === undefined) throw validationFailed({ city: 'unknown_city' })
    values.cityId = cityId
  }

  await db.update(userProfiles).set(values).where(eq(userProfiles.userId, userId))
  return getSelf(db, userId)
}

export async function updatePrivacy(
  db: Database,
  userId: string,
  update: { profileVisibility?: Visibility; attendeeListVisibility?: Visibility },
  now: Date = new Date(),
): Promise<SelfUser> {
  await ensureProfileRow(db, userId, now)
  const values: Partial<typeof userProfiles.$inferInsert> = { updatedAt: now }
  if (update.profileVisibility) values.profileVisibility = update.profileVisibility
  if (update.attendeeListVisibility) values.attendeeListVisibility = update.attendeeListVisibility
  await db.update(userProfiles).set(values).where(eq(userProfiles.userId, userId))
  return getSelf(db, userId)
}

/** Replace the interest set atomically; unknown slugs reject the whole request. */
export async function setInterests(
  db: Database,
  userId: string,
  slugs: string[],
  now: Date = new Date(),
): Promise<SelfUser> {
  const resolved = await resolveCategoryIds(db, slugs)
  if (!resolved) throw validationFailed({ interests: 'unknown_category' })
  const ids = [...resolved.values()]

  await db.transaction(async (tx) => {
    await tx.delete(userInterests).where(eq(userInterests.userId, userId))
    if (ids.length > 0) {
      await tx
        .insert(userInterests)
        .values(ids.map((categoryId) => ({ userId, categoryId, createdAt: now })))
        .onConflictDoNothing()
    }
    await tx.update(users).set({ updatedAt: now }).where(eq(users.id, userId))
  })

  return getSelf(db, userId)
}

/**
 * Complete onboarding: name + at least one interest + optional city, then mark
 * the account onboarded. All-or-nothing, so a failure cannot leave a half-filled
 * profile that the UI would render as "done".
 */
export async function completeOnboarding(
  db: Database,
  userId: string,
  input: { displayName: string; bio?: string | null; city?: string | null; locale?: 'fa' | 'en'; interests: string[] },
  now: Date = new Date(),
): Promise<SelfUser> {
  if (input.interests.length === 0) throw validationFailed({ interests: 'required' })
  const resolved = await resolveCategoryIds(db, input.interests)
  if (!resolved) throw validationFailed({ interests: 'unknown_category' })

  let cityId: string | null = null
  if (input.city !== undefined && input.city !== null) {
    const found = await resolveCityId(db, input.city)
    if (found === undefined) throw validationFailed({ city: 'unknown_city' })
    cityId = found
  }

  await assertDisplayNameAvailable(db, input.displayName, userId)
  await ensureProfileRow(db, userId, now)

  await db.transaction(async (tx) => {
    await tx
      .update(userProfiles)
      .set({
        displayName: input.displayName,
        bio: input.bio ?? null,
        cityId,
        ...(input.locale ? { localePref: input.locale } : {}),
        updatedAt: now,
      })
      .where(eq(userProfiles.userId, userId))
    await tx.delete(userInterests).where(eq(userInterests.userId, userId))
    await tx
      .insert(userInterests)
      .values([...resolved.values()].map((categoryId) => ({ userId, categoryId, createdAt: now })))
    await tx.update(users).set({ onboardedAt: now, updatedAt: now }).where(eq(users.id, userId))
  })

  return getSelf(db, userId)
}

/**
 * A profile as another user sees it.
 *
 * Privacy rules (DOMAIN-MODEL §11): `hidden` → nothing (caller turns `null` into
 * 404 so the id is not confirmed either); `participants-only` → only for the
 * owner here, because attendance-scoped access belongs to the event module
 * (Phase 4) and this phase must not pretend to know who shares an event;
 * `public` → any authenticated caller.
 */
export async function getPublicProfile(
  db: Database,
  profileUserId: string,
  viewerUserId: string,
): Promise<PublicProfile | null> {
  const rows = await db
    .select({
      id: users.id,
      status: users.status,
      displayName: userProfiles.displayName,
      bio: userProfiles.bio,
      visibility: userProfiles.profileVisibility,
      citySlug: cities.slug,
      cityNameFa: cities.nameFa,
      cityNameEn: cities.nameEn,
    })
    .from(users)
    .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
    .leftJoin(cities, eq(cities.id, userProfiles.cityId))
    .where(eq(users.id, profileUserId))
    .limit(1)

  const row = rows[0]
  if (!row) return null
  // Suspended and deleted accounts have no public profile at all.
  if (row.status !== 'active') return null

  const isSelf = row.id === viewerUserId
  const visibility = row.visibility ?? 'participants-only'
  if (!isSelf && visibility !== 'public') return null

  const interests = await db
    .select({ slug: categories.slug })
    .from(userInterests)
    .innerJoin(categories, eq(categories.id, userInterests.categoryId))
    .where(eq(userInterests.userId, profileUserId))
    .orderBy(categories.sortOrder)

  return {
    id: row.id,
    displayName: row.displayName ?? '',
    bio: row.bio,
    city: row.citySlug ? { slug: row.citySlug, nameFa: row.cityNameFa ?? '', nameEn: row.cityNameEn ?? '' } : null,
    interests: interests.map((entry) => entry.slug),
    isSelf,
  }
}

/* -------------------------------------------------------------------------- */
/* Password (optional second factor of convenience, never the only way in)     */
/* -------------------------------------------------------------------------- */

/**
 * Set or replace the password. `keepSessionId` is the session that performed the
 * change (the caller keeps it); every other session is revoked, because a new
 * credential available to an attacker must not also inherit old access.
 */
export async function setPassword(
  db: Database,
  userId: string,
  password: string,
  keepSessionId: string,
  now: Date = new Date(),
): Promise<void> {
  const hash = await hashPassword(password)
  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash: hash, updatedAt: now }).where(eq(users.id, userId))
    await tx
      .update(sessions)
      .set({ revokedAt: now, revokedReason: 'password_changed' })
      .where(
        and(eq(sessions.userId, userId), sql`${sessions.revokedAt} is null`, sql`${sessions.id} <> ${keepSessionId}`),
      )
  })
}

export async function changePassword(
  db: Database,
  userId: string,
  current: string,
  next: string,
  keepSessionId: string,
  now: Date = new Date(),
): Promise<void> {
  const rows = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, userId)).limit(1)
  const stored = rows[0]?.passwordHash ?? null
  if (!stored) throw apiError(400, 'PASSWORD_NOT_SET')
  if (!(await verifyPassword(current, stored))) throw apiError(401, 'PASSWORD_INVALID')
  await setPassword(db, userId, next, keepSessionId, now)
}

/**
 * Password login. Rate limiting and the "no account" answer are handled by the
 * caller, which must respond identically for an unknown phone and a wrong
 * password (no account enumeration).
 */
export async function checkPassword(db: Database, phoneInput: string, password: string): Promise<SelfUser | null> {
  const phone = normalizePhone(phoneInput)
  if (!phone) return null
  const rows = await db
    .select({ id: users.id, passwordHash: users.passwordHash, status: users.status })
    .from(users)
    .where(eq(users.phone, phone))
    .limit(1)
  const row = rows[0]
  if (!row || !row.passwordHash) {
    await verifyPassword(password, TIMING_DUMMY_HASH)
    return null
  }
  if (row.status !== 'active') {
    await verifyPassword(password, row.passwordHash)
    return null
  }
  if (!(await verifyPassword(password, row.passwordHash))) return null
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, row.id))
  return getSelf(db, row.id)
}

/* -------------------------------------------------------------------------- */
/* Account lifecycle (DOMAIN-MODEL §9/§10)                                    */
/* -------------------------------------------------------------------------- */

/**
 * Suspension is an admin action. It revokes every session in the same
 * transaction, so "suspended" and "session still works" can never both be true
 * for even a moment.
 */
export async function suspendAccount(
  db: Database,
  userId: string,
  reason: string,
  now: Date = new Date(),
): Promise<void> {
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(users)
      .set({ status: 'suspended', suspendedAt: now, suspendedReason: reason.slice(0, 500), updatedAt: now })
      .where(eq(users.id, userId))
      .returning({ id: users.id })
    if (updated.length === 0) throw apiError(404, 'NOT_FOUND')
    await tx
      .update(sessions)
      .set({ revokedAt: now, revokedReason: 'account_suspended' })
      .where(and(eq(sessions.userId, userId), sql`${sessions.revokedAt} is null`))
  })
}

export async function restoreAccount(db: Database, userId: string, now: Date = new Date()): Promise<void> {
  await db
    .update(users)
    .set({ status: 'active', suspendedAt: null, suspendedReason: null, updatedAt: now })
    .where(and(eq(users.id, userId), eq(users.status, 'suspended')))
}

export interface DeletionPlan {
  status: 'deletion_pending'
  /** Human-readable consequences the client already showed before confirming. */
  consequences: string[]
  /** Hard deletion is a later, scheduled job; this records the window. */
  anonymizeAfterDays: number
}

/**
 * Request deletion.
 *
 * Consequences this build actually honours: sessions end immediately, login is
 * blocked, future confirmed registrations are cancelled (releasing capacity and
 * notifying the organisers without the attendee's identity), the profile is
 * hidden from other users from this moment, and the phone is released only when
 * anonymization runs.
 */
export async function requestAccountDeletion(
  db: Database,
  userId: string,
  now: Date = new Date(),
): Promise<DeletionPlan> {
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(users)
      .set({ status: 'deletion_pending', deletionRequestedAt: now, updatedAt: now })
      .where(and(eq(users.id, userId), eq(users.status, 'active')))
      .returning({ id: users.id })
    if (updated.length === 0) throw apiError(409, 'INVALID_STATE_TRANSITION')
    // Same transaction as the status change: either the account is blocked and
    // its future seats are released, or neither happened.
    await cancelFutureRegistrationsForAccount(asDatabase(tx), userId, now)
    // A deleted account must stop receiving push notifications immediately.
    await revokeAllPushSubscriptions(asDatabase(tx), userId, now)
    // The public organizer page must disappear at request time, not thirty days
    // later: a deletion-pending account is still a person who asked to be gone.
    await tx
      .update(organizerProfiles)
      .set({
        displayName: '',
        bio: null,
        pageSlug: `deleted-${randomUUID()}`,
        suspendedAt: now,
        suspendedReason: null,
        updatedAt: now,
      })
      .where(eq(organizerProfiles.userId, userId))
    await tx
      .update(sessions)
      .set({ revokedAt: now, revokedReason: 'account_deletion_requested' })
      .where(and(eq(sessions.userId, userId), sql`${sessions.revokedAt} is null`))
  })

  return {
    status: 'deletion_pending',
    consequences: ['account.sessionsRevoked', 'account.publicProfileHidden', 'account.loginBlockedUntilAnonymized'],
    anonymizeAfterDays: 30,
  }
}

/**
 * Anonymize a pending account: remove personal data, keep the row (and its id)
 * so audit entries and future domain rows stay referentially intact. The phone is
 * released, which is what lets the number register again (DOMAIN-MODEL §10).
 *
 * `dorehami_deleted_<uuid>` is not a phone number, so no lookup can find it, and
 * the row's status is `deleted`, which the session resolver refuses.
 */
export async function anonymizeAccount(db: Database, userId: string, now: Date = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(users)
      .set({
        phone: null,
        passwordHash: null,
        status: 'deleted',
        anonymizedAt: now,
        suspendedReason: null,
        updatedAt: now,
      })
      .where(and(eq(users.id, userId), eq(users.status, 'deletion_pending')))
      .returning({ id: users.id })
    if (updated.length === 0) throw apiError(409, 'INVALID_STATE_TRANSITION')
    await tx
      .update(userProfiles)
      .set({ displayName: '', bio: null, cityId: null, updatedAt: now })
      .where(eq(userProfiles.userId, userId))
    // An organizer profile is public. Leaving its display name, bio or
    // verification note behind would keep the person identifiable after the
    // account is gone, and the old slug would keep resolving.
    await tx
      .update(organizerProfiles)
      .set({
        displayName: '',
        bio: null,
        pageSlug: `deleted-${randomUUID()}`,
        verificationNote: null,
        verificationRequestedAt: null,
        verificationReviewedAt: null,
        verificationReviewedBy: null,
        suspendedAt: now,
        suspendedReason: null,
        updatedAt: now,
      })
      .where(eq(organizerProfiles.userId, userId))
    await tx.delete(userInterests).where(eq(userInterests.userId, userId))
  })
}

/** Cancel a pending deletion while the account still exists (before anonymization). */
export async function cancelAccountDeletion(db: Database, userId: string, now: Date = new Date()): Promise<void> {
  await db
    .update(users)
    .set({ status: 'active', deletionRequestedAt: null, updatedAt: now })
    .where(and(eq(users.id, userId), eq(users.status, 'deletion_pending')))
}

/** Helper used by the profile route to keep an empty profile row out of 500s. */
export async function ensureProfile(db: Database, userId: string): Promise<void> {
  await ensureProfileRow(db, userId, new Date())
}
