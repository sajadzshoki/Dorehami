/** Strict wire schemas for Phase 7 organizer/admin routes. Unknown fields are rejected. */
import { z } from 'zod'
import { SETTING_KEYS } from './settings'

const page = z.coerce.number().int().min(1).max(10_000).optional()
const pageSize = z.coerce.number().int().min(1).max(100).optional()
const reason = z.string().trim().min(3).max(500)
const optionalReason = z.string().trim().max(500).nullish()

export const adminUserQuerySchema = z
  .object({
    q: z.string().trim().max(80).optional(),
    status: z.enum(['active', 'deactivated', 'suspended', 'deletion_pending', 'deleted']).optional(),
    role: z.enum(['organizer', 'admin']).optional(),
    page,
    pageSize,
  })
  .strict()

export const adminOrganizerQuerySchema = z
  .object({
    status: z.enum(['unverified', 'pending', 'verified', 'rejected', 'suspended']).optional(),
    page,
    pageSize,
  })
  .strict()

export const adminEventQuerySchema = z
  .object({
    status: z.enum(['draft', 'pending_review', 'published', 'rejected', 'unpublished', 'cancelled']).optional(),
    q: z.string().trim().max(80).optional(),
    page,
    pageSize,
  })
  .strict()

export const adminCommunityQuerySchema = z
  .object({
    status: z.enum(['draft', 'pending_review', 'published', 'rejected', 'suspended', 'archived']).optional(),
    page,
    pageSize,
  })
  .strict()

export const adminAuditQuerySchema = z
  .object({
    actorUserId: z.uuid().optional(),
    action: z.string().trim().max(80).optional(),
    targetType: z.string().trim().max(40).optional(),
    from: z.iso.datetime().optional(),
    to: z.iso.datetime().optional(),
    page,
    pageSize,
  })
  .strict()

export const suspendUserSchema = z.object({ reason, confirm: z.literal(true) }).strict()

export const restoreUserSchema = z.object({ confirm: z.literal(true) }).strict()

export const organizerProfileSchema = z
  .object({
    displayName: z.string().trim().min(2).max(80).optional(),
    bio: z.string().trim().max(500).nullish(),
  })
  .strict()
  .refine((value) => value.displayName !== undefined || value.bio !== undefined, { message: 'empty' })

export const organizerVerificationSchema = z
  .object({ decision: z.enum(['verify', 'reject']), note: z.string().trim().max(500).nullish() })
  .strict()

export const organizerTrustSchema = z.object({ trustLevel: z.enum(['new', 'established']) }).strict()

export const organizerSuspendSchema = z.object({ reason, confirm: z.literal(true) }).strict()

export const adminEventActionSchema = z.object({ reason: optionalReason, confirm: z.literal(true) }).strict()

export const adminCommunityStatusSchema = z
  .object({ action: z.enum(['suspend', 'restore']), reason: optionalReason, confirm: z.literal(true) })
  .strict()

export const settingsUpdateSchema = z.object({ key: z.enum(SETTING_KEYS), value: z.boolean() }).strict()

export const categoryCreateSchema = z
  .object({
    slug: z.string().trim().min(3).max(60),
    nameFa: z.string().trim().min(1).max(80),
    nameEn: z.string().trim().min(1).max(80),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
  })
  .strict()

export const cityCreateSchema = categoryCreateSchema.extend({ province: z.string().trim().max(80).nullish() }).strict()

export const taxonomyUpdateSchema = z
  .object({
    nameFa: z.string().trim().min(1).max(80).optional(),
    nameEn: z.string().trim().min(1).max(80).optional(),
    province: z.string().trim().max(80).nullish(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
  })
  .strict()
