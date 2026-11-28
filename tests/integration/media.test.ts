/**
 * AC-P5 / THREAT-MODEL T-12: media validation and private access.
 *
 * The tests use the in-memory storage adapter (the dev/test implementation of
 * the same port as MinIO). They assert the real upload route, the real
 * authorization checks and the signed-URL shape; they never assert a fake
 * "upload succeeded" state without a persisted `media_assets` row.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { createHarness, type Harness } from './support/auth-harness'
import { activateOrganizer, signIn, type Session } from './support/events-harness'
import { createCommunity, imageForm, joinCommunity, PNG_1X1, publishCommunity } from './support/community-harness'
import { startTestDatabaseServer, type TestDatabaseServer } from '../support/pg-server'
import { runMigrations } from '../support/run-migrations'
import type { CommunityDetail } from '../../server/services/communities/types'

const PHONE_MANAGER = '09121118001'
const PHONE_MEMBER = '09121118002'

interface ErrorBody {
  error: { code: string; details?: Record<string, unknown> }
}
interface MediaResponse {
  data: {
    media: {
      id: string
      purpose: string
      mimeType: string
      sizeBytes: number
      width: number | null
      height: number | null
      url?: string
      expiresAt?: string
    }
  }
}

describe('private media upload and access', () => {
  let server: TestDatabaseServer | undefined
  let harness: Harness
  let manager: Session
  let member: Session
  let community: CommunityDetail

  beforeAll(async () => {
    server = await startTestDatabaseServer()
    const url = await server.createDatabase('dorehami_media')
    expect(runMigrations(url).status).toBe(0)
    harness = await createHarness({ databaseUrl: url, env: { OTP_MAX_PER_IP_PER_HOUR: '500' } })
  }, 180_000)

  afterAll(async () => {
    await harness?.close()
    await server?.stop()
  }, 60_000)

  beforeEach(async () => {
    await harness.db.execute(sql`truncate table
      system_settings,
      direct_messages, direct_conversations, content_reports, media_assets, reactions, comments,
      community_posts, community_memberships, community_categories, communities, user_blocks,
      event_registrations, event_occurrences, event_series, event_categories, events,
      organizer_profiles, notifications, otp_challenges, sessions, rate_limits,
      user_interests, user_profiles, audit_logs, users cascade`)
    harness.sms.reset()
    manager = await signIn(harness, PHONE_MANAGER)
    member = await signIn(harness, PHONE_MEMBER)
    await activateOrganizer(harness, manager)
    community = await createCommunity(harness, manager)
    await joinCommunity(harness, member, community.id)
  })

  async function upload(
    session: Session,
    bytes: Buffer,
    type: string,
    purpose = 'community_cover',
    communityId = community.id,
  ) {
    return harness.call<MediaResponse>('POST', '/api/v1/media', {
      cookie: session.cookie,
      body: imageForm(bytes, type, { purpose, communityId }),
    })
  }

  it('accepts a content-synthesized image, persists metadata and signs access', async () => {
    const response = await upload(manager, PNG_1X1, 'image/png')
    expect(response.status).toBe(201)
    expect(response.body.data.media).toMatchObject({
      purpose: 'community_cover',
      mimeType: 'image/png',
      sizeBytes: PNG_1X1.byteLength,
      width: 1,
      height: 1,
    })
    const mediaId = response.body.data.media.id
    const stored = await harness.db.execute(
      sql`select count(*)::int as count from media_assets where id = ${mediaId} and status = 'active'`,
    )
    expect((stored.rows[0] as { count: number }).count).toBe(1)

    // Draft community: only its manager may resolve the asset.
    const anon = await harness.call<ErrorBody>('GET', `/api/v1/media/${mediaId}`)
    expect(anon.status).toBe(404)
    const memberDenied = await harness.call<ErrorBody>('GET', `/api/v1/media/${mediaId}`, { cookie: member.cookie })
    expect(memberDenied.status).toBe(404)
    const managerUrl = await harness.call<MediaResponse>('GET', `/api/v1/media/${mediaId}`, {
      cookie: manager.cookie,
    })
    expect(managerUrl.status).toBe(200)
    expect(managerUrl.body.data.media.url).toMatch(/^memory:\/\//)
    const expires = new Date(managerUrl.body.data.media.expiresAt as string).getTime()
    expect(expires).toBeGreaterThan(Date.now() + 4 * 60 * 1000)
    expect(expires).toBeLessThanOrEqual(Date.now() + 15 * 60 * 1000)

    const managerBytes = await harness.call<string>(`GET` as string, `/api/v1/media/${mediaId}/content`, {
      cookie: manager.cookie,
    })
    expect(managerBytes.status).toBe(200)
    expect(managerBytes.headers.get('content-type')).toBe('image/png')
    expect(managerBytes.headers.get('x-content-type-options')).toBe('nosniff')

    await publishCommunity(harness, manager, community.id)
    const publicUrl = await harness.call<MediaResponse>('GET', `/api/v1/media/${mediaId}`)
    expect(publicUrl.status).toBe(200)
    const publicBytes = await harness.call('GET', `/api/v1/media/${mediaId}/content`)
    expect(publicBytes.status).toBe(200)
    expect(publicBytes.headers.get('cache-control')).toContain('public')
  })

  it('rejects SVG, spoofed types, oversized files and non-manager uploads', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
    const svgResponse = await upload(manager, svg, 'image/svg+xml')
    expect(svgResponse.status).toBe(400)

    const spoofed = await upload(manager, PNG_1X1, 'image/svg+xml')
    expect(spoofed.status).toBe(400)

    const oversized = await upload(manager, Buffer.alloc(5 * 1024 * 1024 + 1), 'image/png')
    expect(oversized.status).toBe(413)
    expect((oversized.body as unknown as ErrorBody).error.code).toBe('PAYLOAD_TOO_LARGE')

    const nonManager = await upload(member, PNG_1X1, 'image/png')
    expect(nonManager.status).toBe(403)

    const missingOwner = await harness.call<ErrorBody>('POST', '/api/v1/media', {
      cookie: manager.cookie,
      body: imageForm(PNG_1X1, 'image/png', { purpose: 'community_cover' }),
    })
    expect(missingOwner.status).toBe(400)

    const unauthenticated = await harness.call<ErrorBody>('POST', '/api/v1/media', {
      body: imageForm(PNG_1X1, 'image/png', { purpose: 'attachment' }),
    })
    expect(unauthenticated.status).toBe(401)
  })

  it('lets only the uploader delete an asset', async () => {
    const created = await upload(manager, PNG_1X1, 'image/png')
    const mediaId = created.body.data.media.id
    const denied = await harness.call<ErrorBody>('DELETE', `/api/v1/media/${mediaId}`, { cookie: member.cookie })
    expect(denied.status).toBe(404)
    const deleted = await harness.call('DELETE', `/api/v1/media/${mediaId}`, { cookie: manager.cookie })
    expect(deleted.status).toBe(200)
    const after = await harness.call<ErrorBody>('GET', `/api/v1/media/${mediaId}`, { cookie: manager.cookie })
    expect(after.status).toBe(404)
    const rows = await harness.db.execute(sql`select status from media_assets where id = ${mediaId}`)
    expect((rows.rows[0] as { status: string }).status).toBe('deleted')
  })
})
