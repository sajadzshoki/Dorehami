/**
 * Database schema — Phase 3 identity + Phase 4 events.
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
 * Phase 4 adds the event slice: organizer profiles, events, series,
 * materialized occurrences, category tags, registrations and notifications.
 * Phase 5 adds communities, memberships, posts/comments/reactions, direct
 * messaging, blocking, reports and private media metadata.
 * Phase 7 adds organizer verification metadata and the small, non-secret
 * `system_settings` registry used to force publication review.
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

/* ---------------------------------------------------------------- events --- */

/** Capability trust level; gates whether an event publishes directly or is reviewed. */
export const ORGANIZER_TRUST_LEVELS = ['new', 'established'] as const
export type OrganizerTrust = (typeof ORGANIZER_TRUST_LEVELS)[number]

export const ORGANIZER_VERIFICATION = ['unverified', 'pending', 'verified', 'rejected'] as const
export type OrganizerVerification = (typeof ORGANIZER_VERIFICATION)[number]

export const EVENT_FORMATS = ['in_person', 'online', 'hybrid'] as const
export type EventFormat = (typeof EVENT_FORMATS)[number]

export const EVENT_STATUSES = ['draft', 'pending_review', 'published', 'rejected', 'unpublished', 'cancelled'] as const
export type EventStatus = (typeof EVENT_STATUSES)[number]

export const OCCURRENCE_STATUSES = ['scheduled', 'cancelled'] as const
export type OccurrenceStatus = (typeof OCCURRENCE_STATUSES)[number]

export const REGISTRATION_STATUSES = ['confirmed', 'cancelled_by_user', 'cancelled_by_event'] as const
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number]

/**
 * Recurrence subset (ADR-0007): RFC-5545-inspired, anchored to the event
 * timezone. `weekdays` uses 0 = Sunday … 6 = Saturday (the same numbering as
 * `Date#getUTCDay` and `Intl`), independent of the display calendar.
 */
export interface RecurrenceRule {
  frequency: 'daily' | 'weekly' | 'monthly'
  interval: number
  weekdays?: number[] | undefined
  count?: number | undefined
  /** Inclusive local end date (`YYYY-MM-DD`) in the event timezone. */
  until?: string | undefined
}

export const organizerProfiles = pgTable(
  'organizer_profiles',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Stable public identifier for the organizer page. */
    pageSlug: text('page_slug').notNull().unique(),
    displayName: text('display_name').notNull(),
    bio: text('bio'),
    trustLevel: text('trust_level').$type<OrganizerTrust>().notNull().default('established'),
    verificationStatus: text('verification_status').$type<OrganizerVerification>().notNull().default('verified'),
    /** When the organizer asked for a verification decision. Never public. */
    verificationRequestedAt: timestamp('verification_requested_at', { withTimezone: true }),
    verificationReviewedAt: timestamp('verification_reviewed_at', { withTimezone: true }),
    verificationReviewedBy: uuid('verification_reviewed_by').references(() => users.id, { onDelete: 'set null' }),
    /** Admin-only decision note. Not returned by any public organizer payload. */
    verificationNote: text('verification_note'),
    suspendedAt: timestamp('suspended_at', { withTimezone: true }),
    /** Admin-only capability-suspension reason. */
    suspendedReason: text('suspended_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('organizer_trust_check', inList('trust_level', ORGANIZER_TRUST_LEVELS)),
    check('organizer_verification_check', inList('verification_status', ORGANIZER_VERIFICATION)),
    check(
      'organizer_verification_note_len',
      sql`${table.verificationNote} is null or char_length(${table.verificationNote}) <= 500`,
    ),
    check(
      'organizer_suspended_reason_len',
      sql`${table.suspendedReason} is null or char_length(${table.suspendedReason}) <= 500`,
    ),
    index('organizer_profiles_suspended_idx').on(table.suspendedAt),
    index('organizer_profiles_verification_idx').on(table.verificationStatus, table.createdAt),
  ],
)

/**
 * Small, explicitly typed operational settings registry (ERD §2).
 *
 * Only the keys in `server/services/admin/settings.ts` may be written, and none
 * of them is a secret. Secrets remain environment variables; a database row is
 * never an authentication input.
 */
export const systemSettings = pgTable(
  'system_settings',
  {
    key: text('key').primaryKey(),
    value: jsonb('value').$type<string | number | boolean | null>().notNull(),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('system_settings_key_len', sql`char_length(${table.key}) between 1 and 80`),
    index('system_settings_updated_idx').on(table.updatedAt),
  ],
)

/* ------------------------------------------------------------ communities --- */

export const COMMUNITY_STATUSES = ['draft', 'pending_review', 'published', 'rejected', 'suspended', 'archived'] as const
export type CommunityStatus = (typeof COMMUNITY_STATUSES)[number]
export const COMMUNITY_JOIN_POLICIES = ['open', 'approval'] as const
export type CommunityJoinPolicy = (typeof COMMUNITY_JOIN_POLICIES)[number]
export const COMMUNITY_ROLES = ['member', 'manager'] as const
export type CommunityRole = (typeof COMMUNITY_ROLES)[number]
export const MEMBERSHIP_STATUSES = ['pending', 'active', 'left', 'rejected', 'removed'] as const
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number]
export const CONTENT_STATUSES = ['published', 'hidden', 'removed'] as const
export type ContentStatus = (typeof CONTENT_STATUSES)[number]

export const communities = pgTable(
  'communities',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    founderId: uuid('founder_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull(),
    cityId: uuid('city_id').references(() => cities.id, { onDelete: 'set null' }),
    joinPolicy: text('join_policy').$type<CommunityJoinPolicy>().notNull().default('open'),
    publicationStatus: text('publication_status').$type<CommunityStatus>().notNull().default('draft'),
    slug: text('slug').notNull().unique(),
    /** Normalized name + description (ADR-0010). */
    searchText: text('search_text').notNull().default(''),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('communities_status_check', inList('publication_status', COMMUNITY_STATUSES)),
    check('communities_join_policy_check', inList('join_policy', COMMUNITY_JOIN_POLICIES)),
    check('communities_name_len', sql`char_length(${table.name}) between 2 and 80`),
    check('communities_description_len', sql`char_length(${table.description}) between 10 and 2000`),
    index('communities_status_idx').on(table.publicationStatus, table.publishedAt),
    index('communities_city_idx').on(table.cityId),
    index('communities_founder_idx').on(table.founderId),
  ],
)

export const communityCategories = pgTable(
  'community_categories',
  {
    communityId: uuid('community_id')
      .notNull()
      .references(() => communities.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.communityId, table.categoryId] }),
    index('community_categories_category_idx').on(table.categoryId),
  ],
)

export const communityMemberships = pgTable(
  'community_memberships',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    communityId: uuid('community_id')
      .notNull()
      .references(() => communities.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').$type<CommunityRole>().notNull().default('member'),
    status: text('status').$type<MembershipStatus>().notNull().default('pending'),
    joinedAt: timestamp('joined_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('community_memberships_user_unique').on(table.communityId, table.userId),
    check('community_memberships_role_check', inList('role', COMMUNITY_ROLES)),
    check('community_memberships_status_check', inList('status', MEMBERSHIP_STATUSES)),
    index('community_memberships_user_idx').on(table.userId, table.status),
    index('community_memberships_community_idx').on(table.communityId, table.status),
  ],
)

export const communityPosts = pgTable(
  'community_posts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    communityId: uuid('community_id')
      .notNull()
      .references(() => communities.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    status: text('status').$type<ContentStatus>().notNull().default('published'),
    /** Why a moderator acted; never public. */
    moderationReason: text('moderation_reason'),
    editedAt: timestamp('edited_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('community_posts_status_check', inList('status', CONTENT_STATUSES)),
    check('community_posts_body_len', sql`char_length(${table.body}) between 1 and 5000`),
    index('community_posts_feed_idx').on(table.communityId, table.status, table.createdAt),
    index('community_posts_author_idx').on(table.authorId),
  ],
)

export const comments = pgTable(
  'comments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    postId: uuid('post_id')
      .notNull()
      .references(() => communityPosts.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** One level of nesting (DOMAIN-MODEL §6). */
    parentCommentId: uuid('parent_comment_id'),
    body: text('body').notNull(),
    status: text('status').$type<ContentStatus>().notNull().default('published'),
    moderationReason: text('moderation_reason'),
    editedAt: timestamp('edited_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('comments_status_check', inList('status', CONTENT_STATUSES)),
    check('comments_body_len', sql`char_length(${table.body}) between 1 and 2000`),
    index('comments_post_idx').on(table.postId, table.status, table.createdAt),
    index('comments_author_idx').on(table.authorId),
  ],
)

export const reactions = pgTable(
  'reactions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    postId: uuid('post_id').references(() => communityPosts.id, { onDelete: 'cascade' }),
    commentId: uuid('comment_id').references(() => comments.id, { onDelete: 'cascade' }),
    type: text('type').notNull().default('like'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('reactions_type_check', sql`${table.type} in ('like')`),
    check(
      'reactions_exactly_one_target',
      sql`((${table.postId} is not null)::int + (${table.commentId} is not null)::int) = 1`,
    ),
    uniqueIndex('reactions_post_unique')
      .on(table.userId, table.postId)
      .where(sql`${table.postId} is not null`),
    uniqueIndex('reactions_comment_unique')
      .on(table.userId, table.commentId)
      .where(sql`${table.commentId} is not null`),
    index('reactions_post_idx').on(table.postId),
    index('reactions_comment_idx').on(table.commentId),
  ],
)

export const events = pgTable(
  'events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizerId: uuid('organizer_id')
      .notNull()
      .references(() => organizerProfiles.userId, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull(),
    format: text('format').$type<EventFormat>().notNull().default('in_person'),
    cityId: uuid('city_id').references(() => cities.id, { onDelete: 'set null' }),
    /** Optional link; archiving the community sets this null without touching the event. */
    communityId: uuid('community_id').references(() => communities.id, { onDelete: 'set null' }),
    venueText: text('venue_text'),
    /** Protected: revealed only to the organizer and confirmed registrants. */
    onlineUrl: text('online_url'),
    capacityDefault: integer('capacity_default').notNull(),
    publicationStatus: text('publication_status').$type<EventStatus>().notNull().default('draft'),
    contentLocale: text('content_locale').notNull().default('fa'),
    /** Stable ASCII slug (D-08); never changed by a title edit. */
    slug: text('slug').notNull().unique(),
    /** IANA name; recurrence and date filters are interpreted in this zone. */
    timezone: text('timezone').notNull().default('Asia/Tehran'),
    /** Normalized title + description, maintained by the service (ADR-0010). */
    searchText: text('search_text').notNull().default(''),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('events_format_check', inList('format', EVENT_FORMATS)),
    check('events_status_check', inList('publication_status', EVENT_STATUSES)),
    check('events_locale_check', sql`${table.contentLocale} in ('fa', 'en')`),
    check('events_capacity_check', sql`${table.capacityDefault} >= 1`),
    index('events_organizer_idx').on(table.organizerId),
    index('events_status_idx').on(table.publicationStatus, table.publishedAt),
    index('events_city_idx').on(table.cityId),
    index('events_community_idx').on(table.communityId),
  ],
)

export const eventSeries = pgTable(
  'event_series',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventId: uuid('event_id')
      .notNull()
      .unique()
      .references(() => events.id, { onDelete: 'cascade' }),
    rule: jsonb('rule').$type<RecurrenceRule>().notNull(),
    /** First occurrence, stored as the instant the rule anchors to. */
    anchorAt: timestamp('anchor_at', { withTimezone: true }).notNull(),
    durationMinutes: integer('duration_minutes').notNull(),
    timezone: text('timezone').notNull(),
    /** Rolling materialization horizon (ADR-0007). */
    materializedUntil: timestamp('materialized_until', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check('event_series_duration_check', sql`${table.durationMinutes} > 0`)],
)

export const eventOccurrences = pgTable(
  'event_occurrences',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    seriesId: uuid('series_id').references(() => eventSeries.id, { onDelete: 'set null' }),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    capacity: integer('capacity').notNull(),
    /** Maintained inside the registration transaction; never a derived guess. */
    registeredCount: integer('registered_count').notNull().default(0),
    status: text('status').$type<OccurrenceStatus>().notNull().default('scheduled'),
    /** Optimistic concurrency for organizer edits (REVISION_CONFLICT). */
    revision: integer('revision').notNull().default(1),
    /** True once the organizer edited this occurrence directly (ADR-0007). */
    individuallyEdited: boolean('individually_edited').notNull().default(false),
    cancellationReason: text('cancellation_reason'),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('event_occurrences_status_check', inList('status', OCCURRENCE_STATUSES)),
    check('event_occurrences_window_check', sql`${table.startsAt} < ${table.endsAt}`),
    check('event_occurrences_capacity_check', sql`${table.capacity} >= 1`),
    check(
      'event_occurrences_count_check',
      sql`${table.registeredCount} >= 0 and ${table.registeredCount} <= ${table.capacity}`,
    ),
    uniqueIndex('event_occurrences_event_start_unique').on(table.eventId, table.startsAt),
    index('event_occurrences_start_idx')
      .on(table.startsAt)
      .where(sql`${table.status} = 'scheduled'`),
    index('event_occurrences_event_idx').on(table.eventId),
  ],
)

export const eventCategories = pgTable(
  'event_categories',
  {
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.eventId, table.categoryId] }),
    index('event_categories_category_idx').on(table.categoryId),
  ],
)

export const eventRegistrations = pgTable(
  'event_registrations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    occurrenceId: uuid('occurrence_id')
      .notNull()
      .references(() => eventOccurrences.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: text('status').$type<RegistrationStatus>().notNull().default('confirmed'),
    registeredAt: timestamp('registered_at', { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('event_registrations_status_check', inList('status', REGISTRATION_STATUSES)),
    // One *active* registration per user and occurrence; a cancelled row does
    // not block registering again (DOMAIN-MODEL §4).
    uniqueIndex('event_registrations_active_unique')
      .on(table.occurrenceId, table.userId)
      .where(sql`${table.status} = 'confirmed'`),
    index('event_registrations_user_idx').on(table.userId, table.status),
    index('event_registrations_occurrence_idx').on(table.occurrenceId),
  ],
)

/** In-app notifications; Phase 4 writes them, Phase 6 adds read/push UX. */
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    /** Minimal, non-sensitive payload: ids, enums, timestamps and changed fields. */
    payload: jsonb('payload').$type<Record<string, unknown>>(),
    readAt: timestamp('read_at', { withTimezone: true }),
    /** Internal, validated path (THREAT-MODEL T-21). */
    linkPath: text('link_path'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('notifications_user_idx').on(table.userId, table.readAt, table.createdAt)],
)

/**
 * Per-type push preference. In-app notifications are always written (AC-NOTIF);
 * this table only decides whether a push delivery is queued. Missing row = on.
 */
export const notificationPreferences = pgTable(
  'notification_preferences',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    pushEnabled: boolean('push_enabled').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('notification_preferences_user_type_unique').on(table.userId, table.type),
    index('notification_preferences_user_idx').on(table.userId),
  ],
)

export const PUSH_SUBSCRIPTION_STATUSES = ['active', 'revoked'] as const
export type PushSubscriptionStatus = (typeof PUSH_SUBSCRIPTION_STATUSES)[number]

/** Browser PushSubscription. The endpoint is the provider-issued capability URL. */
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    status: text('status').notNull().default('active'),
    failureCount: integer('failure_count').notNull().default(0),
    lastSuccessAt: timestamp('last_success_at', { withTimezone: true }),
    lastFailureAt: timestamp('last_failure_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('push_subscriptions_endpoint_unique').on(table.endpoint),
    index('push_subscriptions_user_idx').on(table.userId, table.status),
    check('push_subscriptions_status_check', sql`${table.status} in ('active', 'revoked')`),
    check('push_subscriptions_failure_count_check', sql`${table.failureCount} >= 0`),
  ],
)

export const PUSH_DELIVERY_STATUSES = ['pending', 'sending', 'sent', 'failed', 'exhausted'] as const
export type PushDeliveryStatus = (typeof PUSH_DELIVERY_STATUSES)[number]

/**
 * Transactional outbox for Web Push. A row is written with the in-app
 * notification, then a background worker attempts provider delivery. Provider
 * failure never rolls back the notification or the domain mutation.
 */
export const pushDeliveries = pgTable(
  'push_deliveries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    notificationId: uuid('notification_id')
      .notNull()
      .references(() => notifications.id, { onDelete: 'cascade' }),
    subscriptionId: uuid('subscription_id')
      .notNull()
      .references(() => pushSubscriptions.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
    lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true }),
    lastStatus: integer('last_status'),
    lastError: text('last_error'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('push_deliveries_pair_unique').on(table.notificationId, table.subscriptionId),
    index('push_deliveries_due_idx').on(table.status, table.nextAttemptAt),
    check(
      'push_deliveries_status_check',
      sql`${table.status} in ('pending', 'sending', 'sent', 'failed', 'exhausted')`,
    ),
    check('push_deliveries_attempts_check', sql`${table.attempts} >= 0`),
  ],
)

/* ------------------------------------------------------- messaging/blocks --- */

export const userBlocks = pgTable(
  'user_blocks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    blockerId: uuid('blocker_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedId: uuid('blocked_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('user_blocks_pair_unique').on(table.blockerId, table.blockedId),
    check('user_blocks_distinct_check', sql`${table.blockerId} <> ${table.blockedId}`),
    index('user_blocks_blocked_idx').on(table.blockedId),
  ],
)

export const directConversations = pgTable(
  'direct_conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Ordered pair: participant_a_id < participant_b_id (enforced by service). */
    participantAId: uuid('participant_a_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    participantBId: uuid('participant_b_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('direct_conversations_pair_unique').on(table.participantAId, table.participantBId),
    check('direct_conversations_distinct_check', sql`${table.participantAId} <> ${table.participantBId}`),
    index('direct_conversations_b_idx').on(table.participantBId),
  ],
)

export const directMessages = pgTable(
  'direct_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => directConversations.id, { onDelete: 'cascade' }),
    senderId: uuid('sender_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('direct_messages_body_len', sql`char_length(${table.body}) between 1 and 2000`),
    index('direct_messages_conversation_idx').on(table.conversationId, table.createdAt),
    index('direct_messages_sender_idx').on(table.senderId),
  ],
)

/* ---------------------------------------------------------------- reports --- */

export const REPORT_TARGET_TYPES = ['community', 'post', 'comment', 'event', 'user', 'message'] as const
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number]
export const REPORT_STATUSES = ['open', 'under_review', 'resolved_action_taken', 'resolved_no_action'] as const
export type ReportStatus = (typeof REPORT_STATUSES)[number]
export const REPORT_REASONS = ['spam', 'harassment', 'hate', 'violence', 'sexual', 'misinformation', 'other'] as const
export type ReportReason = (typeof REPORT_REASONS)[number]

/**
 * One report row. `target_type` + `target_id` is a deliberate, validated
 * relationship rather than six nullable FKs: the service resolves the target
 * and checks the reporter may see it before inserting, and admin reads are
 * scoped by type. The divergence from ERD's "explicit nullable FKs" is recorded
 * in ERD §5.
 */
export const contentReports = pgTable(
  'content_reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reporterId: uuid('reporter_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    targetType: text('target_type').$type<ReportTargetType>().notNull(),
    targetId: uuid('target_id').notNull(),
    reason: text('reason').$type<ReportReason>().notNull(),
    details: text('details'),
    status: text('status').$type<ReportStatus>().notNull().default('open'),
    handledBy: uuid('handled_by').references(() => users.id, { onDelete: 'set null' }),
    handledAt: timestamp('handled_at', { withTimezone: true }),
    resolutionNote: text('resolution_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('content_reports_target_check', inList('target_type', REPORT_TARGET_TYPES)),
    check('content_reports_status_check', inList('status', REPORT_STATUSES)),
    check('content_reports_reason_check', inList('reason', REPORT_REASONS)),
    check('content_reports_details_len', sql`${table.details} is null or char_length(${table.details}) <= 1000`),
    index('content_reports_status_idx').on(table.status, table.createdAt),
    index('content_reports_target_idx').on(table.targetType, table.targetId),
    index('content_reports_reporter_idx').on(table.reporterId),
  ],
)

/* ------------------------------------------------------------------ media --- */

export const MEDIA_STATUSES = ['active', 'deleted'] as const
export type MediaStatus = (typeof MEDIA_STATUSES)[number]
export const MEDIA_PURPOSES = ['community_cover', 'event_cover', 'avatar', 'attachment'] as const
export type MediaPurpose = (typeof MEDIA_PURPOSES)[number]

export const mediaAssets = pgTable(
  'media_assets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    uploaderId: uuid('uploader_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    bucket: text('bucket').notNull(),
    /** Server-generated, opaque object key; never a user filename. */
    objectKey: text('object_key').notNull().unique(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    width: integer('width'),
    height: integer('height'),
    purpose: text('purpose').$type<MediaPurpose>().notNull().default('attachment'),
    status: text('status').$type<MediaStatus>().notNull().default('active'),
    eventId: uuid('event_id').references(() => events.id, { onDelete: 'set null' }),
    communityId: uuid('community_id').references(() => communities.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('media_assets_status_check', inList('status', MEDIA_STATUSES)),
    check('media_assets_purpose_check', inList('purpose', MEDIA_PURPOSES)),
    check('media_assets_size_check', sql`${table.sizeBytes} > 0`),
    check(
      'media_assets_owner_check',
      sql`((${table.eventId} is not null)::int + (${table.communityId} is not null)::int) <= 1`,
    ),
    index('media_assets_event_idx').on(table.eventId),
    index('media_assets_community_idx').on(table.communityId),
    index('media_assets_uploader_idx').on(table.uploaderId),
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
  organizerProfiles,
  events,
  eventSeries,
  eventOccurrences,
  eventCategories,
  eventRegistrations,
  notifications,
  communities,
  communityCategories,
  communityMemberships,
  communityPosts,
  comments,
  reactions,
  userBlocks,
  directConversations,
  directMessages,
  contentReports,
  mediaAssets,
  systemSettings,
} as const
