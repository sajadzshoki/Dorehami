/** Real database counts for the admin dashboard. No sample or fabricated metrics. */
import { and, eq, isNull, sql } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import {
  communities,
  contentReports,
  eventOccurrences,
  eventRegistrations,
  events,
  organizerProfiles,
  users,
} from '../../../db/schema'
import { listAdminAudit } from './audit'
import type { AdminDashboard } from './types'

export async function getAdminDashboard(db: Database, now: Date = new Date()): Promise<AdminDashboard> {
  const [userRows, organizerRows, eventRows, communityRows, reportRows, registrationRows] = await Promise.all([
    db
      .select({
        total: sql<number>`count(*)`.mapWith(Number),
        active: sql<number>`count(*) filter (where ${users.status} = 'active')`.mapWith(Number),
        suspended: sql<number>`count(*) filter (where ${users.status} = 'suspended')`.mapWith(Number),
      })
      .from(users),
    db
      .select({
        total: sql<number>`count(*)`.mapWith(Number),
        pendingVerification:
          sql<number>`count(*) filter (where ${organizerProfiles.verificationStatus} = 'pending')`.mapWith(Number),
        suspended: sql<number>`count(*) filter (where ${organizerProfiles.suspendedAt} is not null)`.mapWith(Number),
      })
      .from(organizerProfiles),
    db
      .select({
        draft: sql<number>`count(*) filter (where ${events.publicationStatus} = 'draft')`.mapWith(Number),
        pendingReview: sql<number>`count(*) filter (where ${events.publicationStatus} = 'pending_review')`.mapWith(
          Number,
        ),
        published: sql<number>`count(*) filter (where ${events.publicationStatus} = 'published')`.mapWith(Number),
        cancelled: sql<number>`count(*) filter (where ${events.publicationStatus} = 'cancelled')`.mapWith(Number),
      })
      .from(events)
      .where(isNull(events.deletedAt)),
    db
      .select({
        pendingReview: sql<number>`count(*) filter (where ${communities.publicationStatus} = 'pending_review')`.mapWith(
          Number,
        ),
        published: sql<number>`count(*) filter (where ${communities.publicationStatus} = 'published')`.mapWith(Number),
        suspended: sql<number>`count(*) filter (where ${communities.publicationStatus} = 'suspended')`.mapWith(Number),
      })
      .from(communities)
      .where(isNull(communities.deletedAt)),
    db
      .select({
        open: sql<number>`count(*) filter (where ${contentReports.status} = 'open')`.mapWith(Number),
        underReview: sql<number>`count(*) filter (where ${contentReports.status} = 'under_review')`.mapWith(Number),
      })
      .from(contentReports),
    db
      .select({ count: sql<number>`count(*)`.mapWith(Number) })
      .from(eventRegistrations)
      .innerJoin(eventOccurrences, eq(eventOccurrences.id, eventRegistrations.occurrenceId))
      .where(
        and(
          eq(eventRegistrations.status, 'confirmed'),
          eq(eventOccurrences.status, 'scheduled'),
          sql`${eventOccurrences.startsAt} > ${now}`,
        ),
      ),
  ])

  const recentAudit = await listAdminAudit(db, { pageSize: 10 })
  return {
    users: userRows[0] ?? { total: 0, active: 0, suspended: 0 },
    organizers: organizerRows[0] ?? { total: 0, pendingVerification: 0, suspended: 0 },
    events: eventRows[0] ?? { draft: 0, pendingReview: 0, published: 0, cancelled: 0 },
    communities: communityRows[0] ?? { pendingReview: 0, published: 0, suspended: 0 },
    reports: reportRows[0] ?? { open: 0, underReview: 0 },
    registrations: { confirmedUpcoming: registrationRows[0]?.count ?? 0 },
    recentAudit: recentAudit.items,
  }
}
