/** Helpers for Phase 5 suites: every mutation goes through the public API. */
import { expect } from 'vitest'
import type { Harness } from './auth-harness'
import type { CommunityDetail } from '../../../server/services/communities/types'
import type { Session } from './events-harness'

export interface CommunityOverrides {
  name?: string
  description?: string
  city?: string | null
  categories?: string[]
  joinPolicy?: 'open' | 'approval'
  slug?: string
}

export async function createCommunity(
  harness: Harness,
  session: Session,
  overrides: CommunityOverrides = {},
): Promise<CommunityDetail> {
  const response = await harness.call<{ data: { community: CommunityDetail } }>('POST', '/api/v1/communities', {
    cookie: session.cookie,
    body: {
      name: 'باشگاه آزمایشی',
      description: 'یک جامعه آزمایشی برای جریان‌های فاز پنج.',
      city: 'tehran',
      categories: ['culture'],
      joinPolicy: 'open',
      ...overrides,
    },
  })
  expect(response.status).toBe(201)
  return response.body.data.community
}

export async function publishCommunity(harness: Harness, session: Session, id: string): Promise<CommunityDetail> {
  const response = await harness.call<{ data: { community: CommunityDetail } }>(
    'POST',
    `/api/v1/communities/${id}/publish`,
    { cookie: session.cookie, body: {} },
  )
  expect(response.status).toBe(200)
  return response.body.data.community
}

export async function joinCommunity(harness: Harness, session: Session, id: string) {
  return harness.call<{ data: { membership: { status: string } } }>('POST', `/api/v1/communities/${id}/join`, {
    cookie: session.cookie,
    body: {},
  })
}

export const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)

export function imageForm(bytes: Buffer, type: string, fields: Record<string, string>): FormData {
  const form = new FormData()
  form.set('file', new File([new Uint8Array(bytes)], 'image.png', { type }))
  for (const [key, value] of Object.entries(fields)) form.set(key, value)
  return form
}
