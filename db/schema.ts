/**
 * Database schema — Phase 3: identity, sessions, profiles, onboarding.
 *
 * Conventions (ERD.md §2, ADR-0003/0004):
 *  - UUID primary keys, `timestamptz` in UTC, `snake_case` columns.
 *  - Enumerations are check-constrained text, chosen once here and used
 *    everywhere (ERD lets each phase pick; this phase picks text + CHECK).
 *  - Secrets are stored only as hashes: OTP codes, session tokens, passwords.
 *    A raw code/token/password never reaches a column, a log line or an API
 *    response.
 *  - `audit_logs` is append-only: a trigger in migration 0001 rejects UPDATE and
 *    DELETE, so the guarantee does not depend on application discipline.
 *
 * Phase 3 deliberately adds only the identity slice. Events, registrations,
 * communities, posts and messages are Phase 4+ and are not declared here.
 */
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

/** Lifecycle of an account (DOMAIN-MODEL §9/§10). */
/** `suspended` is an admin action; `deactivated` is the user's own choice. */
export const USER_STATUSES = ['active', 'deactivated', 'suspended', 'deletion_pending', 'deleted'] as const
export type UserStatus = (typeof USER_STATUSES)[number]

/** Who may see a profile, and who sees attendee identities (DOMAIN-MODEL §1/§11). */
export const VISIBILITIES = ['public', 'participants-only', 'hidden'] as const
export type Visibility = (typeof VISIBILITIES)[number]

export const OTP_PURPOSES = ['login', 'password_change', 'account_deletion'] as const
export type OtpPurpose = (typeof OTP_PURPOSES)[number]

const inList = (column: string, values: readonly string[]) =>
  sql.raw(`"${column}" in (${values.map((value) => `'${value}'`).join(', ')})`)

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /**
     * E.164, normalized on write. Nullable on purpose: an anonymized (deleted)
     * account releases its number, and Phase 3 ships no other lookup key that
     * would keep the person identifiable.
     */
    phone: text('phone'),
    /** scrypt hash (`scrypt$N$r$p$salt$derived`); null until a password is set. */
    passwordHash: text('password_hash'),
    status: text('status').$type<UserStatus>().notNull().default('active'),
    isPlatformAdmin: boolean('is_platform_admin').notNull().default(false),
    onboardedAt: timestamp('onboarded_at', { withTimezone: true }),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    deletionRequestedAt: timestamp('deletion_requested_at', { withTimezone: true }),
    anonymizedAt: timestamp('anonymized_at', { withTimezone: true }),
    suspendedAt: timestamp('suspended_at', { withTimezone: true }),
    /** Why the account was suspended; admin-only, never returned publicly. */
    suspendedReason: text('suspended_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Partial unique index: many deleted accounts legitimately have `phone = null`,
    // and a released number must be able to register a new account.
    uniqueIndex('users_phone_unique')
      .on(table.phone)
      .where(sql`${table.phone} is not null`),
    index('users_status_idx').on(table.status),
    check('users_status_check', inList('status', USER_STATUSES)),
    check('users_deleted_has_no_phone', sql`(${table.status} <> 'deleted' or ${table.phone} is null)`),
  ],
)

export const cities = pgTable(
  'cities',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull().unique(),
    nameFa: text('name_fa').notNull(),
    nameEn: text('name_en').notNull(),
    province: text('province'),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [index('cities_active_idx').on(table.isActive, table.sortOrder)],
)

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull().unique(),
    nameFa: text('name_fa').notNull(),
    nameEn: text('name_en').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [index('categories_active_idx').on(table.isActive, table.sortOrder)],
)

export const userProfiles = pgTable(
  'user_profiles',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    displayName: text('display_name').notNull(),
    bio: text('bio'),
    cityId: uuid('city_id').references(() => cities.id, { onDelete: 'set null' }),
    /** `fa` or `en`; separate from the interface locale cookie. */
    localePref: text('locale_pref').notNull().default('fa'),
    profileVisibility: text('profile_visibility').$type<Visibility>().notNull().default('participants-only'),
    attendeeListVisibility: text('attendee_list_visibility').$type<Visibility>().notNull().default('participants-only'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('user_profiles_locale_check', sql`${table.localePref} in ('fa', 'en')`),
    check('user_profiles_visibility_check', inList('profile_visibility', VISIBILITIES)),
    check('user_profiles_attendee_visibility_check', inList('attendee_list_visibility', VISIBILITIES)),
    // 0..60: an account exists before onboarding fills the name, and an anonymized
    // account is emptied (the API still requires 1..60 on every write).
    check('user_profiles_display_name_len', sql`char_length(${table.displayName}) between 0 and 60`),
    check('user_profiles_bio_len', sql`${table.bio} is null or char_length(${table.bio}) <= 500`),
    index('user_profiles_city_idx').on(table.cityId),
  ],
)

export const userInterests = pgTable(
  'user_interests',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.categoryId] }),
    index('user_interests_category_idx').on(table.categoryId),
  ],
)

export const otpChallenges = pgTable(
  'otp_challenges',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    phone: text('phone').notNull(),
    purpose: text('purpose').$type<OtpPurpose>().notNull(),
    /** HMAC-SHA256(server secret, salt ‖ code). The code itself is never stored. */
    codeHash: text('code_hash').notNull(),
    salt: text('salt').notNull(),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    /** Hashed requester IP — enough for abuse review, not a location record. */
    requesterIpHash: text('requester_ip_hash'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('otp_phone_purpose_idx').on(table.phone, table.purpose, table.createdAt),
    index('otp_expiry_idx').on(table.expiresAt),
    check('otp_purpose_check', inList('purpose', OTP_PURPOSES)),
    check('otp_attempts_check', sql`${table.attempts} >= 0 and ${table.attempts} <= ${table.maxAttempts}`),
  ],
)

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** HMAC-SHA256(server secret, token). The bearer token is never stored. */
    tokenHash: text('token_hash').notNull().unique(),
    userAgent: text('user_agent'),
    ipHash: text('ip_hash'),
    /** Sliding idle deadline; extended on use, never past `expiresAt`. */
    idleExpiresAt: timestamp('idle_expires_at', { withTimezone: true }).notNull(),
    /** Absolute deadline; a session can never outlive it. */
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedReason: text('revoked_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('sessions_user_idx').on(table.userId),
    index('sessions_expiry_idx').on(table.expiresAt),
    check('sessions_window_check', sql`${table.idleExpiresAt} <= ${table.expiresAt}`),
  ],
)

/**
 * Sliding-window counters. A row per (bucket, key, window start); the unique
 * constraint makes the increment atomic under concurrency, so two parallel
 * requests cannot both "pass" the last remaining slot.
 */
export const rateLimits = pgTable(
  'rate_limits',
  {
    bucket: text('bucket').notNull(),
    keyHash: text('key_hash').notNull(),
    windowStart: timestamp('window_start', { withTimezone: true }).notNull(),
    count: integer('count').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.bucket, table.keyHash, table.windowStart] }),
    index('rate_limits_window_idx').on(table.windowStart),
    check('rate_limits_count_check', sql`${table.count} >= 0`),
  ],
)

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Null for system/anonymous actions (e.g. a login attempt for a new number). */
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    targetType: text('target_type'),
    targetId: text('target_id'),
    /** Minimal, non-sensitive context. Never codes, tokens, passwords or bodies. */
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    ipHash: text('ip_hash'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('audit_actor_idx').on(table.actorUserId),
    index('audit_target_idx').on(table.targetType, table.targetId),
    index('audit_created_idx').on(table.createdAt),
  ],
)

export const schema = {
  users,
  cities,
  categories,
  userProfiles,
  userInterests,
  otpChallenges,
  sessions,
  rateLimits,
  auditLogs,
} as const
