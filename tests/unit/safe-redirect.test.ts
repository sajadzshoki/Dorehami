/** Phase 8: the post-login redirect cannot leave this origin. */
import { describe, expect, it } from 'vitest'
import { safeRedirect } from '../../app/utils/safe-redirect'

describe('safeRedirect', () => {
  it('keeps ordinary same-origin paths', () => {
    expect(safeRedirect('/events/abc?x=1')).toBe('/events/abc?x=1')
    expect(safeRedirect('/')).toBe('/')
  })

  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/%5Cevil.example',
    '/login?redirect=/app',
    '/\u0000evil',
    'javascript:alert(1)',
    '',
  ])('rejects %s', (value) => {
    expect(safeRedirect(value)).toBe('/')
  })

  it('rejects non-strings and caps length', () => {
    expect(safeRedirect(undefined)).toBe('/')
    expect(safeRedirect({ path: '/app' })).toBe('/')
    expect(safeRedirect(`/${'a'.repeat(500)}`)).toHaveLength(300)
  })
})
