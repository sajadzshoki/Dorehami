/**
 * In-process HTTP harness for the Phase 3 API.
 *
 * Why in-process and not a spawned production server: these tests must drive
 * **real HTTP** (real cookies, real status codes, real headers) against a **real
 * PostgreSQL** row set, and they must be able to move the clock to prove expiry
 * and cooldown. Spawning `.output/server/index.mjs` would give neither a
 * deterministic clock nor a fresh schema per file.
 *
 * What is still real: the H3 event pipeline (`toWebRequest` → route handler →
 * `toWebResponse`), `h3`'s cookie helpers, every route module, every service, the
 * Drizzle queries and the migrations applied by `scripts/db-migrate.mjs`.
 * What is substituted: nothing in the request path. The SMS adapter is the
 * documented mock, and the clock is injectable on the *service* calls used by the
 * time-travel tests only.
 */
import { createApp, createRouter, toWebHandler } from 'h3'
import type { H3Event } from 'h3'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type pg from 'pg'
import { vi } from 'vitest'

import otpRequest from '../../../server/api/v1/auth/otp/request.post'
import otpVerify from '../../../server/api/v1/auth/otp/verify.post'
import passwordLogin from '../../../server/api/v1/auth/password.post'
import logout from '../../../server/api/v1/auth/logout.post'
import logoutAll from '../../../server/api/v1/auth/logout-all.post'
import sessionGet from '../../../server/api/v1/auth/session.get'
import meGet from '../../../server/api/v1/me/index.get'
import meProfile from '../../../server/api/v1/me/profile.patch'
import mePrivacy from '../../../server/api/v1/me/privacy.patch'
import meInterests from '../../../server/api/v1/me/interests.put'
import meOnboarding from '../../../server/api/v1/me/onboarding.post'
import mePasswordSet from '../../../server/api/v1/me/password.post'
import mePasswordChange from '../../../server/api/v1/me/password.patch'
import meSessions from '../../../server/api/v1/me/sessions/index.get'
import meSessionDelete from '../../../server/api/v1/me/sessions/[id].delete'
import meAccountDelete from '../../../server/api/v1/me/account.delete'
import meAccountOtp from '../../../server/api/v1/me/account/otp.post'
import meAccountVerify from '../../../server/api/v1/me/account/verify.post'
import catalogGet from '../../../server/api/v1/catalog/index.get'
import profileGet from '../../../server/api/v1/profiles/[id].get'
import devSmsLast from '../../../server/api/dev/sms/last.get'
import devStatus from '../../../server/api/dev/status.get'
import eventsList from '../../../server/api/v1/events/index.get'
import eventDetail from '../../../server/api/v1/events/[slug].get'
import eventIcs from '../../../server/api/v1/events/[slug]/calendar.ics.get'
import calendarGet from '../../../server/api/v1/calendar/index.get'
import registerOccurrence from '../../../server/api/v1/occurrences/[id]/registrations.post'
import attendeesGet from '../../../server/api/v1/occurrences/[id]/attendees.get'
import organizerGet from '../../../server/api/v1/me/organizer/index.get'
import organizerActivate from '../../../server/api/v1/me/organizer/index.post'
import organizerPatch from '../../../server/api/v1/me/organizer/index.patch'
import organizerVerificationRequest from '../../../server/api/v1/me/organizer/verification.post'
import organizerCommunitiesGet from '../../../server/api/v1/me/organizer/communities/index.get'
import organizerEventRegistrationsGet from '../../../server/api/v1/me/organizer/events/[id]/registrations.get'
import organizerEventsGet from '../../../server/api/v1/me/organizer/events/index.get'
import organizerEventsPost from '../../../server/api/v1/me/organizer/events/index.post'
import organizerEventGet from '../../../server/api/v1/me/organizer/events/[id].get'
import organizerEventPatch from '../../../server/api/v1/me/organizer/events/[id].patch'
import organizerEventPublish from '../../../server/api/v1/me/organizer/events/[id]/publish.post'
import organizerEventCancel from '../../../server/api/v1/me/organizer/events/[id]/cancel.post'
import organizerOccurrencePost from '../../../server/api/v1/me/organizer/events/[id]/occurrences/index.post'
import organizerOccurrencePatch from '../../../server/api/v1/me/organizer/events/[id]/occurrences/[occurrenceId].patch'
import organizerOccurrenceCancel from '../../../server/api/v1/me/organizer/events/[id]/occurrences/[occurrenceId]/cancel.post'
import organizerSeriesPut from '../../../server/api/v1/me/organizer/events/[id]/series.put'
import myRegistrationsGet from '../../../server/api/v1/me/registrations/index.get'
import myRegistrationDelete from '../../../server/api/v1/me/registrations/[id].delete'
import notificationsGet from '../../../server/api/v1/notifications/index.get'
import notificationsRead from '../../../server/api/v1/notifications/read.post'
import notificationsUnread from '../../../server/api/v1/notifications/unread-count.get'
import notificationPreferencesGet from '../../../server/api/v1/me/notification-preferences/index.get'
import notificationPreferencesPut from '../../../server/api/v1/me/notification-preferences/index.put'
import pushConfig from '../../../server/api/v1/push/config.get'
import pushSubscriptionsGet from '../../../server/api/v1/push/subscriptions/index.get'
import pushSubscriptionsPost from '../../../server/api/v1/push/subscriptions/index.post'
import pushSubscriptionsDelete from '../../../server/api/v1/push/subscriptions/index.delete'
import organizerPageGet from '../../../server/api/v1/organizers/[slug].get'
import adminReview from '../../../server/api/v1/admin/events/[id]/review.post'
import adminDashboard from '../../../server/api/v1/admin/dashboard.get'
import adminUsersList from '../../../server/api/v1/admin/users/index.get'
import adminUserGet from '../../../server/api/v1/admin/users/[id].get'
import adminUserSuspend from '../../../server/api/v1/admin/users/[id]/suspend.post'
import adminUserRestore from '../../../server/api/v1/admin/users/[id]/restore.post'
import adminOrganizersList from '../../../server/api/v1/admin/organizers/index.get'
import adminOrganizerVerification from '../../../server/api/v1/admin/organizers/[id]/verification.post'
import adminOrganizerTrust from '../../../server/api/v1/admin/organizers/[id]/trust.post'
import adminOrganizerSuspend from '../../../server/api/v1/admin/organizers/[id]/suspend.post'
import adminOrganizerRestore from '../../../server/api/v1/admin/organizers/[id]/restore.post'
import adminEventsList from '../../../server/api/v1/admin/events/index.get'
import adminEventUnpublish from '../../../server/api/v1/admin/events/[id]/unpublish.post'
import adminEventCancel from '../../../server/api/v1/admin/events/[id]/cancel.post'
import adminCommunitiesList from '../../../server/api/v1/admin/communities/index.get'
import adminCommunityStatus from '../../../server/api/v1/admin/communities/[id]/status.post'
import adminAuditList from '../../../server/api/v1/admin/audit-logs.get'
import adminSettingsGet from '../../../server/api/v1/admin/settings/index.get'
import adminSettingsPatch from '../../../server/api/v1/admin/settings/index.patch'
import adminTaxonomyGet from '../../../server/api/v1/admin/taxonomy.get'
import adminCategoryCreate from '../../../server/api/v1/admin/categories/index.post'
import adminCategoryPatch from '../../../server/api/v1/admin/categories/[id].patch'
import adminCityCreate from '../../../server/api/v1/admin/cities/index.post'
import adminCityPatch from '../../../server/api/v1/admin/cities/[id].patch'

import communitiesList from '../../../server/api/v1/communities/index.get'
import communitiesCreate from '../../../server/api/v1/communities/index.post'
import communityDetail from '../../../server/api/v1/communities/by-slug/[slug].get'
import communityEvents from '../../../server/api/v1/communities/by-slug/[slug]/events.get'
import communityPatch from '../../../server/api/v1/communities/[id].patch'
import communityDelete from '../../../server/api/v1/communities/[id].delete'
import communityPublish from '../../../server/api/v1/communities/[id]/publish.post'
import communityJoin from '../../../server/api/v1/communities/[id]/join.post'
import communityLeave from '../../../server/api/v1/communities/[id]/leave.post'
import communityMembers from '../../../server/api/v1/communities/[id]/members.get'
import communityMemberDecide from '../../../server/api/v1/communities/[id]/members/decide.post'
import communityMemberManager from '../../../server/api/v1/communities/[id]/members/[userId]/manager.post'
import communityMemberDemote from '../../../server/api/v1/communities/[id]/members/[userId]/manager.delete'
import communityTransfer from '../../../server/api/v1/communities/[id]/transfer.post'
import communityPostsList from '../../../server/api/v1/communities/[id]/posts/index.get'
import communityPostsCreate from '../../../server/api/v1/communities/[id]/posts/index.post'
import postDetail from '../../../server/api/v1/posts/[id].get'
import postPatch from '../../../server/api/v1/posts/[id].patch'
import postDelete from '../../../server/api/v1/posts/[id].delete'
import postComments from '../../../server/api/v1/posts/[id]/comments.post'
import postReaction from '../../../server/api/v1/posts/[id]/reactions.post'
import postModerate from '../../../server/api/v1/posts/[id]/moderate.post'
import commentPatch from '../../../server/api/v1/comments/[id].patch'
import commentDelete from '../../../server/api/v1/comments/[id].delete'
import commentReaction from '../../../server/api/v1/comments/[id]/reactions.post'
import commentModerate from '../../../server/api/v1/comments/[id]/moderate.post'
import reportCreate from '../../../server/api/v1/reports/index.post'
import adminReportsList from '../../../server/api/v1/admin/reports/index.get'
import adminReportResolve from '../../../server/api/v1/admin/reports/[id]/resolve.post'
import adminCommunityReview from '../../../server/api/v1/admin/communities/[id]/review.post'
import adminContentModerate from '../../../server/api/v1/admin/content/[type]/[id]/moderate.post'
import blocksList from '../../../server/api/v1/blocks/index.get'
import blockCreate from '../../../server/api/v1/blocks/index.post'
import blockDelete from '../../../server/api/v1/blocks/[userId].delete'
import conversationsList from '../../../server/api/v1/conversations/index.get'
import conversationCreate from '../../../server/api/v1/conversations/index.post'
import conversationDetail from '../../../server/api/v1/conversations/[id].get'
import messageCreate from '../../../server/api/v1/conversations/[id]/messages.post'
import eventCommunityLink from '../../../server/api/v1/me/organizer/events/[id]/community.put'
import mediaUpload from '../../../server/api/v1/media/index.post'
import mediaDetail from '../../../server/api/v1/media/[id].get'
import mediaContent from '../../../server/api/v1/media/[id]/content.get'
import mediaDelete from '../../../server/api/v1/media/[id].delete'

export interface HarnessOptions {
  databaseUrl: string
  env?: Record<string, string>
}

export interface ApiResponse<T = unknown> {
  status: number
  body: T
  headers: Headers
  /** Cookie name → value, from `set-cookie` (last write wins, like a browser). */
  cookies: Record<string, string>
  rawCookies: string[]
}

export interface Harness {
  db: NodePgDatabase<Record<string, never>>
  pool: pg.Pool
  /** Run a request as `cookie` (a raw `name=value; name2=value2` header). */
  call<T = unknown>(
    method: string,
    path: string,
    options?: { body?: unknown; cookie?: string; headers?: Record<string, string> },
  ): Promise<ApiResponse<T>>
  /** The mock adapter's most recent code for a number (dev/test only). */
  lastCode(phone: string): string | undefined
  /** The mock adapter instance, for failure injection. */
  sms: { failNext: number; deliveries: { phone: string; code: string }[]; reset(): void }
  close(): Promise<void>
}

type RouteModule = (event: H3Event) => unknown

const ROUTES: [string, string, RouteModule][] = [
  ['POST', '/api/v1/auth/otp/request', otpRequest as RouteModule],
  ['POST', '/api/v1/auth/otp/verify', otpVerify as RouteModule],
  ['POST', '/api/v1/auth/password', passwordLogin as RouteModule],
  ['POST', '/api/v1/auth/logout', logout as RouteModule],
  ['POST', '/api/v1/auth/logout-all', logoutAll as RouteModule],
  ['GET', '/api/v1/auth/session', sessionGet as RouteModule],
  ['GET', '/api/v1/me', meGet as RouteModule],
  ['PATCH', '/api/v1/me/profile', meProfile as RouteModule],
  ['PATCH', '/api/v1/me/privacy', mePrivacy as RouteModule],
  ['PUT', '/api/v1/me/interests', meInterests as RouteModule],
  ['POST', '/api/v1/me/onboarding', meOnboarding as RouteModule],
  ['POST', '/api/v1/me/password', mePasswordSet as RouteModule],
  ['PATCH', '/api/v1/me/password', mePasswordChange as RouteModule],
  ['GET', '/api/v1/me/sessions', meSessions as RouteModule],
  ['DELETE', '/api/v1/me/sessions/:id', meSessionDelete as RouteModule],
  ['DELETE', '/api/v1/me/account', meAccountDelete as RouteModule],
  ['POST', '/api/v1/me/account/otp', meAccountOtp as RouteModule],
  ['POST', '/api/v1/me/account/verify', meAccountVerify as RouteModule],
  ['GET', '/api/v1/catalog', catalogGet as RouteModule],
  ['GET', '/api/v1/profiles/:id', profileGet as RouteModule],
  ['GET', '/api/v1/events', eventsList as RouteModule],
  ['GET', '/api/v1/events/:slug', eventDetail as RouteModule],
  ['GET', '/api/v1/events/:slug/calendar.ics', eventIcs as RouteModule],
  ['GET', '/api/v1/calendar', calendarGet as RouteModule],
  ['POST', '/api/v1/occurrences/:id/registrations', registerOccurrence as RouteModule],
  ['GET', '/api/v1/occurrences/:id/attendees', attendeesGet as RouteModule],
  ['GET', '/api/v1/me/organizer', organizerGet as RouteModule],
  ['POST', '/api/v1/me/organizer', organizerActivate as RouteModule],
  ['PATCH', '/api/v1/me/organizer', organizerPatch as RouteModule],
  ['POST', '/api/v1/me/organizer/verification', organizerVerificationRequest as RouteModule],
  ['GET', '/api/v1/me/organizer/communities', organizerCommunitiesGet as RouteModule],
  ['GET', '/api/v1/me/organizer/events/:id/registrations', organizerEventRegistrationsGet as RouteModule],
  ['GET', '/api/v1/me/organizer/events', organizerEventsGet as RouteModule],
  ['POST', '/api/v1/me/organizer/events', organizerEventsPost as RouteModule],
  ['GET', '/api/v1/me/organizer/events/:id', organizerEventGet as RouteModule],
  ['PATCH', '/api/v1/me/organizer/events/:id', organizerEventPatch as RouteModule],
  ['POST', '/api/v1/me/organizer/events/:id/publish', organizerEventPublish as RouteModule],
  ['POST', '/api/v1/me/organizer/events/:id/cancel', organizerEventCancel as RouteModule],
  ['POST', '/api/v1/me/organizer/events/:id/occurrences', organizerOccurrencePost as RouteModule],
  ['PATCH', '/api/v1/me/organizer/events/:id/occurrences/:occurrenceId', organizerOccurrencePatch as RouteModule],
  [
    'POST',
    '/api/v1/me/organizer/events/:id/occurrences/:occurrenceId/cancel',
    organizerOccurrenceCancel as RouteModule,
  ],
  ['PUT', '/api/v1/me/organizer/events/:id/series', organizerSeriesPut as RouteModule],
  ['GET', '/api/v1/me/registrations', myRegistrationsGet as RouteModule],
  ['DELETE', '/api/v1/me/registrations/:id', myRegistrationDelete as RouteModule],
  ['GET', '/api/v1/notifications', notificationsGet as RouteModule],
  ['POST', '/api/v1/notifications/read', notificationsRead as RouteModule],
  ['GET', '/api/v1/notifications/unread-count', notificationsUnread as RouteModule],
  ['GET', '/api/v1/me/notification-preferences', notificationPreferencesGet as RouteModule],
  ['PUT', '/api/v1/me/notification-preferences', notificationPreferencesPut as RouteModule],
  ['GET', '/api/v1/push/config', pushConfig as RouteModule],
  ['GET', '/api/v1/push/subscriptions', pushSubscriptionsGet as RouteModule],
  ['POST', '/api/v1/push/subscriptions', pushSubscriptionsPost as RouteModule],
  ['DELETE', '/api/v1/push/subscriptions', pushSubscriptionsDelete as RouteModule],
  ['GET', '/api/v1/organizers/:slug', organizerPageGet as RouteModule],
  ['POST', '/api/v1/admin/events/:id/review', adminReview as RouteModule],
  ['GET', '/api/v1/admin/dashboard', adminDashboard as RouteModule],
  ['GET', '/api/v1/admin/users', adminUsersList as RouteModule],
  ['GET', '/api/v1/admin/users/:id', adminUserGet as RouteModule],
  ['POST', '/api/v1/admin/users/:id/suspend', adminUserSuspend as RouteModule],
  ['POST', '/api/v1/admin/users/:id/restore', adminUserRestore as RouteModule],
  ['GET', '/api/v1/admin/organizers', adminOrganizersList as RouteModule],
  ['POST', '/api/v1/admin/organizers/:id/verification', adminOrganizerVerification as RouteModule],
  ['POST', '/api/v1/admin/organizers/:id/trust', adminOrganizerTrust as RouteModule],
  ['POST', '/api/v1/admin/organizers/:id/suspend', adminOrganizerSuspend as RouteModule],
  ['POST', '/api/v1/admin/organizers/:id/restore', adminOrganizerRestore as RouteModule],
  ['GET', '/api/v1/admin/events', adminEventsList as RouteModule],
  ['POST', '/api/v1/admin/events/:id/unpublish', adminEventUnpublish as RouteModule],
  ['POST', '/api/v1/admin/events/:id/cancel', adminEventCancel as RouteModule],
  ['GET', '/api/v1/admin/communities', adminCommunitiesList as RouteModule],
  ['POST', '/api/v1/admin/communities/:id/status', adminCommunityStatus as RouteModule],
  ['GET', '/api/v1/admin/audit-logs', adminAuditList as RouteModule],
  ['GET', '/api/v1/admin/settings', adminSettingsGet as RouteModule],
  ['PATCH', '/api/v1/admin/settings', adminSettingsPatch as RouteModule],
  ['GET', '/api/v1/admin/taxonomy', adminTaxonomyGet as RouteModule],
  ['POST', '/api/v1/admin/categories', adminCategoryCreate as RouteModule],
  ['PATCH', '/api/v1/admin/categories/:id', adminCategoryPatch as RouteModule],
  ['POST', '/api/v1/admin/cities', adminCityCreate as RouteModule],
  ['PATCH', '/api/v1/admin/cities/:id', adminCityPatch as RouteModule],
  ['GET', '/api/v1/communities', communitiesList as RouteModule],
  ['POST', '/api/v1/communities', communitiesCreate as RouteModule],
  ['GET', '/api/v1/communities/by-slug/:slug', communityDetail as RouteModule],
  ['GET', '/api/v1/communities/by-slug/:slug/events', communityEvents as RouteModule],
  ['PATCH', '/api/v1/communities/:id', communityPatch as RouteModule],
  ['DELETE', '/api/v1/communities/:id', communityDelete as RouteModule],
  ['POST', '/api/v1/communities/:id/publish', communityPublish as RouteModule],
  ['POST', '/api/v1/communities/:id/join', communityJoin as RouteModule],
  ['POST', '/api/v1/communities/:id/leave', communityLeave as RouteModule],
  ['GET', '/api/v1/communities/:id/members', communityMembers as RouteModule],
  ['POST', '/api/v1/communities/:id/members/decide', communityMemberDecide as RouteModule],
  ['POST', '/api/v1/communities/:id/members/:userId/manager', communityMemberManager as RouteModule],
  ['DELETE', '/api/v1/communities/:id/members/:userId/manager', communityMemberDemote as RouteModule],
  ['POST', '/api/v1/communities/:id/transfer', communityTransfer as RouteModule],
  ['GET', '/api/v1/communities/:id/posts', communityPostsList as RouteModule],
  ['POST', '/api/v1/communities/:id/posts', communityPostsCreate as RouteModule],
  ['GET', '/api/v1/posts/:id', postDetail as RouteModule],
  ['PATCH', '/api/v1/posts/:id', postPatch as RouteModule],
  ['DELETE', '/api/v1/posts/:id', postDelete as RouteModule],
  ['POST', '/api/v1/posts/:id/comments', postComments as RouteModule],
  ['POST', '/api/v1/posts/:id/reactions', postReaction as RouteModule],
  ['POST', '/api/v1/posts/:id/moderate', postModerate as RouteModule],
  ['PATCH', '/api/v1/comments/:id', commentPatch as RouteModule],
  ['DELETE', '/api/v1/comments/:id', commentDelete as RouteModule],
  ['POST', '/api/v1/comments/:id/reactions', commentReaction as RouteModule],
  ['POST', '/api/v1/comments/:id/moderate', commentModerate as RouteModule],
  ['POST', '/api/v1/reports', reportCreate as RouteModule],
  ['GET', '/api/v1/admin/reports', adminReportsList as RouteModule],
  ['POST', '/api/v1/admin/reports/:id/resolve', adminReportResolve as RouteModule],
  ['POST', '/api/v1/admin/communities/:id/review', adminCommunityReview as RouteModule],
  ['POST', '/api/v1/admin/content/:type/:id/moderate', adminContentModerate as RouteModule],
  ['GET', '/api/v1/blocks', blocksList as RouteModule],
  ['POST', '/api/v1/blocks', blockCreate as RouteModule],
  ['DELETE', '/api/v1/blocks/:userId', blockDelete as RouteModule],
  ['GET', '/api/v1/conversations', conversationsList as RouteModule],
  ['POST', '/api/v1/conversations', conversationCreate as RouteModule],
  ['GET', '/api/v1/conversations/:id', conversationDetail as RouteModule],
  ['POST', '/api/v1/conversations/:id/messages', messageCreate as RouteModule],
  ['PUT', '/api/v1/me/organizer/events/:id/community', eventCommunityLink as RouteModule],
  ['POST', '/api/v1/media', mediaUpload as RouteModule],
  ['GET', '/api/v1/media/:id', mediaDetail as RouteModule],
  ['GET', '/api/v1/media/:id/content', mediaContent as RouteModule],
  ['DELETE', '/api/v1/media/:id', mediaDelete as RouteModule],
  ['GET', '/api/dev/sms/last', devSmsLast as RouteModule],
  ['GET', '/api/dev/status', devStatus as RouteModule],
]

function parseCookies(headers: Headers): { cookies: Record<string, string>; raw: string[] } {
  const raw = headers.getSetCookie?.() ?? []
  const cookies: Record<string, string> = {}
  for (const line of raw) {
    const [pair] = line.split(';')
    const index = pair?.indexOf('=') ?? -1
    if (!pair || index < 0) continue
    cookies[pair.slice(0, index)] = pair.slice(index + 1)
  }
  return { cookies, raw }
}

export async function createHarness(options: HarnessOptions): Promise<Harness> {
  process.env.NODE_ENV = options.env?.NODE_ENV ?? 'test'
  process.env.DATABASE_URL = options.databaseUrl
  process.env.SESSION_SECRET = options.env?.SESSION_SECRET ?? 'test-only-session-secret-0123456789abcdef'
  process.env.SMS_PROVIDER = options.env?.SMS_PROVIDER ?? 'mock'
  // The harness models a reverse-proxied deployment: it always sets the header.
  process.env.TRUST_PROXY_HEADERS = options.env?.TRUST_PROXY_HEADERS ?? 'true'
  delete process.env.LOG_LEVEL
  for (const [key, value] of Object.entries(options.env ?? {})) process.env[key] = value

  // Config and the database handle are process-level singletons; reset both so
  // this harness owns the connection it is about to use.
  const configModule = await import('../../../server/utils/config')
  configModule.resetConfigCache()
  const dbModule = await import('../../../server/utils/db')
  const { createMockProvider } = await import('../../../server/services/sms/mock')
  const httpModule = await import('../../../server/utils/http')

  const sms = createMockProvider()
  httpModule.setMockSmsProvider(sms)

  // Silence the structured logger: these tests assert behaviour, and a failing
  // assertion should not be buried in a hundred request log lines.
  const { setLogger } = await import('../../../server/utils/logger')
  const { pino } = await import('pino')
  setLogger(pino({ level: 'silent' }))

  const dbHandle = dbModule.createDatabaseHandle(configModule.getAppConfig())

  const app = createApp()
  const router = createRouter()
  for (const [method, path, handler] of ROUTES) {
    const register = router[method.toLowerCase() as 'get' | 'post' | 'patch' | 'put' | 'delete']
    register.call(router, path, handler as never)
  }
  app.use(router)
  const handler = toWebHandler(app)

  return {
    db: dbHandle.db,
    pool: dbHandle.pool,
    sms,
    lastCode(phone: string) {
      return sms.lastFor(phone)?.code
    },
    async call<T>(
      method: string,
      path: string,
      callOptions: { body?: unknown; cookie?: string; headers?: Record<string, string> } = {},
    ): Promise<ApiResponse<T>> {
      const headers = new Headers({ 'x-forwarded-for': '203.0.113.7', ...(callOptions.headers ?? {}) })
      if (callOptions.cookie) headers.set('cookie', callOptions.cookie)
      let body: string | FormData | undefined
      // `Request` rejects a body on GET/HEAD; callers pass `{}` uniformly, so
      // drop it here rather than making every test remember the rule.
      const bodyAllowed = method !== 'GET' && method !== 'HEAD'
      if (callOptions.body !== undefined && bodyAllowed) {
        if (callOptions.body instanceof FormData) {
          // The Request constructor adds the multipart boundary itself.
          body = callOptions.body
        } else {
          headers.set('content-type', 'application/json')
          body = JSON.stringify(callOptions.body)
        }
      }
      const init: RequestInit = { method, headers }
      if (body !== undefined) init.body = body
      const request = new Request(`http://localhost${path}`, init)
      const response = await handler(request)
      const parsed = parseCookies(response.headers)
      const text = await response.text()
      let json: unknown
      try {
        json = text ? JSON.parse(text) : undefined
      } catch {
        json = text
      }
      return {
        status: response.status,
        body: json as T,
        headers: response.headers,
        cookies: parsed.cookies,
        rawCookies: parsed.raw,
      }
    },
    async close() {
      await dbHandle.pool.end()
      await dbModule.closeDatabase()
      setLogger(undefined)
      httpModule.setMockSmsProvider(undefined)
    },
  }
}

/** Cookie header from one or more `name=value` pairs. */
export function cookieHeader(pairs: Record<string, string | undefined>): string {
  return Object.entries(pairs)
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([name, value]) => `${name}=${value}`)
    .join('; ')
}

/** `vi`, re-exported so suites do not import vitest twice. */
export { vi }
