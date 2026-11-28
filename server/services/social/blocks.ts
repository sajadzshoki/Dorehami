/**
 * Directional blocking (DOMAIN-MODEL §12, D-05, THREAT-MODEL T-07).
 *
 * Blocking is recorded in one direction, but the *effect* is symmetric:
 * neither party can message the other, and content authored by either is
 * filtered from the other's feeds. The blocked party is never told — no API
 * returns "you are blocked", no count changes, no notification is emitted.
 */
import { and, eq, or } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import { apiError } from '../../utils/errors'
import { userBlocks, users } from '../../../db/schema'

export async function blockUser(db: Database, blockerId: string, blockedId: string): Promise<void> {
  if (blockerId === blockedId) throw apiError(400, 'VALIDATION_FAILED', { fields: { userId: 'invalid' } })
  const target = await db.select({ id: users.id }).from(users).where(eq(users.id, blockedId)).limit(1)
  if (!target[0]) throw apiError(404, 'NOT_FOUND')
  await db.insert(userBlocks).values({ blockerId, blockedId }).onConflictDoNothing()
}

export async function unblockUser(db: Database, blockerId: string, blockedId: string): Promise<void> {
  await db.delete(userBlocks).where(and(eq(userBlocks.blockerId, blockerId), eq(userBlocks.blockedId, blockedId)))
}

/** Only the blocker's own list is readable; being blocked is invisible. */
export async function listBlockedUserIds(db: Database, blockerId: string): Promise<string[]> {
  const rows = await db
    .select({ blockedId: userBlocks.blockedId })
    .from(userBlocks)
    .where(eq(userBlocks.blockerId, blockerId))
    .orderBy(userBlocks.createdAt)
  return rows.map((row) => row.blockedId)
}

export async function blockedEitherDirection(db: Database, a: string, b: string): Promise<boolean> {
  const rows = await db
    .select({ id: userBlocks.id })
    .from(userBlocks)
    .where(
      or(
        and(eq(userBlocks.blockerId, a), eq(userBlocks.blockedId, b)),
        and(eq(userBlocks.blockerId, b), eq(userBlocks.blockedId, a)),
      ),
    )
    .limit(1)
  return Boolean(rows[0])
}

/** User ids whose content is hidden from the viewer (either direction). */
export async function hiddenAuthorIds(db: Database, viewerId: string): Promise<string[]> {
  const rows = await db
    .select({ blockerId: userBlocks.blockerId, blockedId: userBlocks.blockedId })
    .from(userBlocks)
    .where(or(eq(userBlocks.blockerId, viewerId), eq(userBlocks.blockedId, viewerId)))
  const ids = new Set<string>()
  for (const row of rows) ids.add(row.blockerId === viewerId ? row.blockedId : row.blockerId)
  return [...ids]
}

/** Used by messaging: block check is symmetric and yields no information. */
export async function assertNotBlocked(db: Database, a: string, b: string): Promise<void> {
  if (await blockedEitherDirection(db, a, b)) throw apiError(403, 'FORBIDDEN', { reason: 'interaction_blocked' })
}
