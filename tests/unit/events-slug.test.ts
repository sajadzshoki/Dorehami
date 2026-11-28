import { describe, expect, it } from 'vitest'
import { randomSlug, slugifyAscii } from '../../server/services/events/slug'

describe('event slugs', () => {
  it('produces stable ASCII slugs for Latin titles', () => {
    expect(slugifyAscii('  Rooftop Tea & Music!  ')).toBe('rooftop-tea-music')
    expect(slugifyAscii('Café Nights')).toBe('cafe-nights')
  })

  it('falls back to an opaque stable-looking identifier for Persian titles', () => {
    expect(slugifyAscii('چای روی بام')).toBe('')
    const slug = randomSlug('چای روی بام')
    expect(slug).toMatch(/^event-[a-f0-9]{8}$/)
  })

  it('appends entropy so two identical titles never collide', () => {
    expect(randomSlug('Rooftop Tea')).not.toBe(randomSlug('Rooftop Tea'))
  })
})
