import { z } from 'zod'
import { COMMUNITY_JOIN_POLICIES, REPORT_REASONS, REPORT_TARGET_TYPES } from '../../../db/schema'

const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])$/
const term = z.string().trim().max(60)

export const communityCreateSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().min(10).max(2000),
    city: z.string().trim().max(60).nullable().optional(),
    categories: z.array(z.string().trim().min(1).max(40)).min(1).max(3),
    joinPolicy: z.enum(COMMUNITY_JOIN_POLICIES).default('open'),
    slug: z.string().regex(SLUG, 'invalid_slug').optional(),
  })
  .strict()

export const communityUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    description: z.string().trim().min(10).max(2000).optional(),
    city: z.string().trim().max(60).nullable().optional(),
    categories: z.array(z.string().trim().min(1).max(40)).min(1).max(3).optional(),
    joinPolicy: z.enum(COMMUNITY_JOIN_POLICIES).optional(),
  })
  .strict()

export const communityListQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    category: z
      .union([z.string().trim().max(40), z.array(z.string().trim().max(40))])
      .optional()
      .transform((value) => (value === undefined ? undefined : Array.isArray(value) ? value : [value])),
    city: z
      .union([term, z.array(term)])
      .optional()
      .transform((value) => (value === undefined ? undefined : Array.isArray(value) ? value : [value])),
    sort: z.enum(['active', 'newest', 'popular']).default('active'),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    pageSize: z.coerce.number().int().min(1).max(48).default(12),
  })
  .strict()

export const emptySchema = z.object({}).strict()

export const membershipDecisionSchema = z
  .object({ userId: z.string().uuid(), decision: z.enum(['approve', 'reject']) })
  .strict()

export const managerSchema = z.object({ userId: z.string().uuid() }).strict()
export const roleSchema = z.object({ role: z.enum(['manager', 'member']) }).strict()
export const archiveSchema = z.object({ reason: z.string().trim().max(500).optional() }).strict()

export const postCreateSchema = z.object({ body: z.string().trim().min(1).max(5000) }).strict()
export const postUpdateSchema = z.object({ body: z.string().trim().min(1).max(5000) }).strict()
export const commentCreateSchema = z
  .object({
    body: z.string().trim().min(1).max(2000),
    parentCommentId: z.string().uuid().optional(),
  })
  .strict()

export const moderationSchema = z
  .object({
    action: z.enum(['hide', 'remove', 'restore']),
    reason: z.string().trim().max(500).optional(),
  })
  .strict()

export const reportCreateSchema = z
  .object({
    targetType: z.enum(REPORT_TARGET_TYPES),
    targetId: z.string().uuid(),
    reason: z.enum(REPORT_REASONS),
    details: z.string().trim().max(1000).optional(),
  })
  .strict()

export const reportResolveSchema = z
  .object({
    status: z.enum(['under_review', 'resolved_action_taken', 'resolved_no_action']),
    note: z.string().trim().max(1000).optional(),
  })
  .strict()

export const blockSchema = z.object({ userId: z.string().uuid() }).strict()
export const conversationCreateSchema = z.object({ userId: z.string().uuid() }).strict()
export const messageCreateSchema = z.object({ body: z.string().trim().min(1).max(2000) }).strict()
export const communityLinkSchema = z.object({ communityId: z.string().uuid().nullable() }).strict()

export const membersQuerySchema = z.object({ status: z.enum(['active', 'pending']).optional() }).strict()
