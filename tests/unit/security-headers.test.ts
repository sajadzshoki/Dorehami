/** Phase 8: response hardening is present and production-only where it matters. */
import { describe, expect, it } from 'vitest'
import { securityHeaders } from '../../server/utils/security-headers'

describe('security headers', () => {
  it('sets a same-origin CSP with no inline script exception', () => {
    const headers = securityHeaders({ environment: 'production' })
    const csp = headers['content-security-policy'] ?? ''
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("script-src 'self'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("frame-ancestors 'self'")
    expect(csp).not.toContain("'unsafe-eval'")
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'")
  })

  it('uses a nonce for the inline Nuxt bootstrap scripts', () => {
    const csp = securityHeaders({ environment: 'production', nonce: 'abc123' })['content-security-policy'] ?? ''
    expect(csp).toContain("script-src 'self' 'nonce-abc123'")
  })

  it('enables HSTS and DENY framing only in production', () => {
    const production = securityHeaders({ environment: 'production' })
    expect(production['strict-transport-security']).toContain('max-age=31536000')
    expect(production['x-frame-options']).toBe('DENY')
    expect(production['content-security-policy']).toContain('upgrade-insecure-requests')

    const dev = securityHeaders({ environment: 'development' })
    expect(dev['strict-transport-security']).toBeUndefined()
    expect(dev['x-frame-options']).toBeUndefined()
    expect(dev['content-security-policy']).not.toContain('upgrade-insecure-requests')
  })

  it('keeps MIME sniffing, referrer and feature policies closed', () => {
    const headers = securityHeaders({ environment: 'test' })
    expect(headers['x-content-type-options']).toBe('nosniff')
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin')
    expect(headers['permissions-policy']).toContain('camera=()')
    expect(headers['cross-origin-opener-policy']).toBe('same-origin')
  })
})
