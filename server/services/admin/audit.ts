/**
 * Authorized audit reads (ADR-0016). Append-only log, no mutation path here.
 * The response exposes actor/action/target/minimal metadata only — never the
 * request IP hash, which is operational data rather than an audit field.
 */
import { and, desc, eq, gte, lte, sql, type SQL } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import { auditLogs, userProfiles, users } from '../../../db/schema'
import type { AdminAuditRow } from './types'

export interface AdminAuditFilters {
  actorUserId?: string | undefined
  action?: string | undefined
  targetType?: string | undefined
  from?: string | undefined
  to?: string | undefined
  page?: number | undefined
  pageSize?: number | undefined
}

export async function listAdminAudit(
  db: Database,
  filters: AdminAuditFilters = {},
): Promise<{ items: AdminAuditRow[]; total: number; page: number; pageSize: number }> {
  const pageSize = Math.min(Math.max(filters.pageSize ?? 50, 1), 100)
  const page = Math.max(filters.page ?? 1, 1)
  const conditions: SQL[] = []
  if (filters.actorUserId) conditions.push(eq(auditLogs.actorUserId, filters.actorUserId))
  if (filters.action) conditions.push(sql`${auditLogs.action} = ${filters.action}`)
  if (filters.targetType) conditions.push(eq(auditLogs.targetType, filters.targetType))
  if (filters.from) {
    const from = new Date(filters.from)
    if (!Number.isNaN(from.getTime())) conditions.push(gte(auditLogs.createdAt, from))
  }
  if (filters.to) {
    const to = new Date(filters.to)
    if (!Number.isNaN(to.getTime())) conditions.push(lte(auditLogs.createdAt, to))
  }
  const where = conditions.length ? and(...conditions) : undefined

  const rows = await db
    .select({
      id: auditLogs.id,
      actorUserId: auditLogs.actorUserId,
      displayName: userProfiles.displayName,
      action: auditLogs.action,
      targetType: auditLogs.targetType,
      targetId: auditLogs.targetId,
      metadata: auditLogs.metadata,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorUserId))
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(where)
    .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize)

  const totals = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(auditLogs)
    .where(where)

  return {
    items: rows.map((row) => ({
      id: row.id,
      actor: row.actorUserId ? { userId: row.actorUserId, displayName: row.displayName ?? '' } : null,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      metadata: (row.metadata as AdminAuditRow['metadata']) ?? null,
      createdAt: row.createdAt.toISOString(),
    })),
    total: totals[0]?.count ?? 0,
    page,
    pageSize,
  }
}
