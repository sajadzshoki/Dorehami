/** Phase 8: inline JSON-LD must not be able to close its own script element. */
import { describe, expect, it } from 'vitest'
import { serializeJsonLd } from '../../app/utils/safe-json'

describe('serializeJsonLd', () => {
  it('escapes the sequence that would break out of a script block', () => {
    const output = serializeJsonLd({ name: '</script><script>alert(1)</script>' })
    expect(output).not.toContain('</script>')
    expect(output).not.toContain('<script>')
    expect(output).toContain('\\u003c/script\\u003e')
  })

  it('escapes ampersands and line separators but stays valid JSON', () => {
    const output = serializeJsonLd({ title: 'a & b', note: 'x\u2028y\u2029z' })
    expect(output).toContain('\\u0026')
    expect(output).toContain('\\u2028')
    expect(output).toContain('\\u2029')
    expect(JSON.parse(output)).toEqual({ title: 'a & b', note: 'x\u2028y\u2029z' })
  })

  it('returns JSON null for undefined', () => {
    expect(serializeJsonLd(undefined)).toBe('null')
  })
})
