/**
 * `/sitemap.xml` — indexable public resources only.
 *
 * Included: the localized landing/discovery/calendar/community/about pages, and
 * every published, non-deleted event/community plus organizers that still have a
 * published future event. Excluded on purpose: drafts, suspended organizers and
 * every authenticated workspace (which also carries `x-robots-tag: noindex`).
 */
import { and, eq, isNull, sql } from 'drizzle-orm'
import { getAppConfig } from '../utils/config'
import { database } from '../utils/http'
import { communities, events, organizerProfiles } from '../../db/schema'

const STATIC_PATHS = ['', '/discover', '/calendar', '/communities', '/about', '/help'] as const

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function urlEntry(loc: string, lastmod: string | undefined, alternates: Array<{ lang: string; href: string }>): string {
  const links = alternates
    .map((entry) => `    <xhtml:link rel="alternate" hreflang="${entry.lang}" href="${xmlEscape(entry.href)}"/>`)
    .join('\n')
  return [
    '  <url>',
    `    <loc>${xmlEscape(loc)}</loc>`,
    ...(lastmod ? [`    <lastmod>${lastmod}</lastmod>`] : []),
    ...(links ? [links] : []),
    '  </url>',
  ].join('\n')
}

export default defineEventHandler(async (event) => {
  const base = (getAppConfig().appBaseUrl ?? 'https://dorehami.ir').replace(/\/+$/, '')
  const db = database()

  const now = new Date()
  const publishedEvents = await db
    .select({ slug: events.slug, updatedAt: events.updatedAt })
    .from(events)
    .where(
      and(
        eq(events.publicationStatus, 'published'),
        isNull(events.deletedAt),
        sql`exists (
          select 1 from event_occurrences occurrence
          where occurrence.event_id = ${events.id}
            and occurrence.status = 'scheduled'
            and occurrence.starts_at > ${now}
        )`,
      ),
    )
    .limit(5_000)

  const publishedCommunities = await db
    .select({ slug: communities.slug, updatedAt: communities.updatedAt })
    .from(communities)
    .where(and(eq(communities.publicationStatus, 'published'), isNull(communities.deletedAt)))
    .limit(5_000)

  const organizers = await db
    .select({ slug: organizerProfiles.pageSlug, updatedAt: organizerProfiles.updatedAt })
    .from(organizerProfiles)
    .where(
      and(
        isNull(organizerProfiles.suspendedAt),
        sql`exists (
          select 1 from events event
          where event.organizer_id = ${organizerProfiles.userId}
            and event.publication_status = 'published'
            and event.deleted_at is null
        )`,
      ),
    )
    .limit(5_000)

  const entries: string[] = []
  for (const path of STATIC_PATHS) {
    entries.push(
      urlEntry(`${base}/fa${path}`, undefined, [
        { lang: 'fa', href: `${base}/fa${path}` },
        { lang: 'en', href: `${base}/en${path}` },
        { lang: 'x-default', href: `${base}/fa${path}` },
      ]),
    )
    entries.push(
      urlEntry(`${base}/en${path}`, undefined, [
        { lang: 'fa', href: `${base}/fa${path}` },
        { lang: 'en', href: `${base}/en${path}` },
        { lang: 'x-default', href: `${base}/fa${path}` },
      ]),
    )
  }
  for (const item of publishedEvents) {
    entries.push(
      urlEntry(`${base}/fa/events/${item.slug}`, item.updatedAt.toISOString(), [
        { lang: 'fa', href: `${base}/fa/events/${item.slug}` },
        { lang: 'en', href: `${base}/en/events/${item.slug}` },
        { lang: 'x-default', href: `${base}/fa/events/${item.slug}` },
      ]),
    )
  }
  for (const item of publishedCommunities) {
    entries.push(
      urlEntry(`${base}/fa/communities/${item.slug}`, item.updatedAt.toISOString(), [
        { lang: 'fa', href: `${base}/fa/communities/${item.slug}` },
        { lang: 'en', href: `${base}/en/communities/${item.slug}` },
        { lang: 'x-default', href: `${base}/fa/communities/${item.slug}` },
      ]),
    )
  }
  for (const item of organizers) {
    entries.push(
      urlEntry(`${base}/fa/organizers/${item.slug}`, item.updatedAt.toISOString(), [
        { lang: 'fa', href: `${base}/fa/organizers/${item.slug}` },
        { lang: 'en', href: `${base}/en/organizers/${item.slug}` },
        { lang: 'x-default', href: `${base}/fa/organizers/${item.slug}` },
      ]),
    )
  }

  setResponseHeader(event, 'content-type', 'application/xml; charset=utf-8')
  setResponseHeader(event, 'cache-control', 'public, max-age=3600')
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...entries,
    '</urlset>',
    '',
  ].join('\n')
})
