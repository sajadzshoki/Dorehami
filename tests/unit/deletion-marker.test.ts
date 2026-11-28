import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppConfig } from '../../server/utils/config'
import { DELETE_REAUTH_COOKIE, signDeleteMarker, verifyDeleteMarker } from '../../server/services/auth/deletion-marker'

const USER = '3f0c2a1e-1111-4222-8333-444455556666'
const OTHER_USER = '3f0c2a1e-9999-4222-8333-444455556666'

// The marker is the only proof a password-less account can offer for an
// irreversible action, so the tests pin exactly what it must not allow: another
// user, an expired marker, a tampered payload or signature, or a missing one.
const config = { sessionSecret: 'unit-test-secret-0123456789abcdef', environment: 'test' } as unknown as AppConfig

describe('deletion re-authentication marker', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-14T10:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('round-trips for the same user with a ten-minute cookie age', () => {
    const marker = signDeleteMarker(config, USER)
    expect(marker.maxAge).toBe(600)
    expect(marker.value).toMatch(/^[A-Za-z0-9_-]+\.[0-9a-f]{64}$/)
    expect(verifyDeleteMarker(config, USER, marker.value)).toBe(true)
    expect(DELETE_REAUTH_COOKIE).toBe('dorehami_delete_reauth')
  })

  it('refuses a marker issued for a different account', () => {
    const { value } = signDeleteMarker(config, USER)
    expect(verifyDeleteMarker(config, OTHER_USER, value)).toBe(false)
  })

  it('expires after the ten-minute window', () => {
    const { value } = signDeleteMarker(config, USER)
    vi.setSystemTime(new Date('2026-10-14T10:09:59Z'))
    expect(verifyDeleteMarker(config, USER, value)).toBe(true)
    vi.setSystemTime(new Date('2026-10-14T10:10:01Z'))
    expect(verifyDeleteMarker(config, USER, value)).toBe(false)
  })

  it('rejects a tampered signature or payload', () => {
    const { value } = signDeleteMarker(config, USER)
    const [payload, signature] = value.split('.') as [string, string]
    const flipped = `${signature.slice(0, -1)}${signature.endsWith('a') ? 'b' : 'a'}`
    expect(verifyDeleteMarker(config, USER, `${payload}.${flipped}`)).toBe(false)

    // Re-labelling the payload to another user invalidates the signature.
    const forgedPayload = Buffer.from(`${OTHER_USER}:${Date.now() + 60_000}`).toString('base64url')
    expect(verifyDeleteMarker(config, OTHER_USER, `${forgedPayload}.${signature}`)).toBe(false)
  })

  it('rejects markers signed with a different secret', () => {
    const { value } = signDeleteMarker(config, USER)
    const other = { ...config, sessionSecret: 'a-completely-different-secret-0123456789' } as AppConfig
    expect(verifyDeleteMarker(other, USER, value)).toBe(false)
  })

  it('rejects missing and malformed values instead of throwing', () => {
    for (const value of [undefined, '', 'not-a-marker', 'abc.def', '.', 'a.b.c']) {
      expect(verifyDeleteMarker(config, USER, value)).toBe(false)
    }
  })
})
