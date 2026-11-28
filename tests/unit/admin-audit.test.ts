/** Phase 7: the audit writer refuses secret-shaped or free-text metadata. */
import { describe, expect, it } from 'vitest'
import { assertSafeAuditMetadata } from '../../server/services/audit'
import { SETTING_DEFINITIONS, SETTING_KEYS } from '../../server/services/admin/settings'

describe('audit metadata safety', () => {
  it('accepts ids, counts, enums and booleans', () => {
    expect(() =>
      assertSafeAuditMetadata({
        status: 'verified',
        cancelledRegistrations: 2,
        revokedLogins: 3,
        hasExplanation: true,
        eventId: null,
      }),
    ).not.toThrow()
  })

  it.each(['password', 'passwordHash', 'sessionToken', 'otpCode', 'authorization', 'cookie', 'phoneNumber'])(
    'rejects the secret-shaped key %s',
    (key) => {
      expect(() => assertSafeAuditMetadata({ [key]: 'x' })).toThrow(/unsafe audit metadata/)
    },
  )

  it('rejects moderator free text keys and over-long values', () => {
    expect(() => assertSafeAuditMetadata({ reason: 'a free-text reason' })).toThrow(/unsafe/)
    expect(() => assertSafeAuditMetadata({ note: 'a free-text note' })).toThrow(/unsafe/)
    expect(() => assertSafeAuditMetadata({ summary: 'x'.repeat(201) })).toThrow(/too long/)
  })
})

describe('system settings registry', () => {
  it('contains only the documented, non-secret review toggles', () => {
    expect(SETTING_KEYS).toEqual(['review.events_require_review', 'review.communities_require_review'])
    for (const key of SETTING_KEYS) expect(SETTING_DEFINITIONS[key].type).toBe('boolean')
  })
})
