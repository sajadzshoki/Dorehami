/**
 * Audit log writer (ADR-0016).
 *
 * Append-only: this module exposes `record` and `list` and nothing else. The
 * database trigger added in migration 0001 rejects UPDATE/DELETE, so the
 * guarantee holds even against a future careless query.
 *
 * What may go into `metadata`: ids, counts, enum values, booleans. Never a phone
 * number, a code, a token, a password, an email or free text supplied by a
 * client. The writer is deliberately typed as `Record<string, string | number |
 * boolean | null>` so an object (which could be a request body) cannot be passed
 * by accident.
 */
import { desc, eq, and } from 'drizzle-orm'
import type { Database } from '../utils/db'
import { auditLogs } from '../../db/schema'

export type AuditMetadata = Record<string, string | number | boolean | null>

/**
 * Keys that must never reach the append-only log, even by accident.
 *
 * The writer accepts scalar metadata only, but a future call site could still
 * pass `{ token: '…' }`. This deny-list turns that mistake into a 500 during
 * development/tests instead of a permanent secret in an undeletable table.
 * `reason`/`note`/`details` are also excluded: moderation notes are free text
 * supplied by a person and belong in a domain column, not in audit metadata.
 */
const FORBIDDEN_METADATA_KEY =
  /(pass(word)?|token|secret|otp|code|authorization|cookie|session|phone|message|body|content|details|reason|note)/i

export function assertSafeAuditMetadata(metadata: AuditMetadata | undefined): void {
  if (!metadata) return
  for (const [key, value] of Object.entries(metadata)) {
    if (FORBIDDEN_METADATA_KEY.test(key)) throw new Error(`unsafe audit metadata key: ${key}`)
    if (typeof value === 'string' && value.length > 200) {
      throw new Error(`audit metadata value too long: ${key}`)
    }
  }
}

export interface AuditEntry {
  actorUserId?: string | null
  action: string
  targetType?: string | null
  targetId?: string | null
  metadata?: AuditMetadata
  ipHash?: string | null
}

export async function record(db: Database, entry: AuditEntry): Promise<void> {
  assertSafeAuditMetadata(entry.metadata)
  await db.insert(auditLogs).values({
    actorUserId: entry.actorUserId ?? null,
    action: entry.action,
    targetType: entry.targetType ?? null,
    targetId: entry.targetId ?? null,
    metadata: entry.metadata ?? null,
    ipHash: entry.ipHash ?? null,
  })
}

export interface AuditRow {
  id: string
  actorUserId: string | null
  action: string
  targetType: string | null
  targetId: string | null
  metadata: AuditMetadata | null
  createdAt: string
}

export async function listForTarget(db: Database, targetType: string, targetId: string): Promise<AuditRow[]> {
  const rows = await db
    .select()
    .from(auditLogs)
    .where(and(eq(auditLogs.targetType, targetType), eq(auditLogs.targetId, targetId)))
    .orderBy(desc(auditLogs.createdAt))
    .limit(100)
  return rows.map((row) => ({
    id: row.id,
    actorUserId: row.actorUserId,
    action: row.action,
    targetType: row.targetType,
    targetId: row.targetId,
    metadata: (row.metadata as AuditMetadata | null) ?? null,
    createdAt: row.createdAt.toISOString(),
  }))
}
