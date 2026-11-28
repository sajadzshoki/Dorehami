/** Phase 6 push copy: localized, useful, and free of private content. */
import { describe, expect, it } from 'vitest'
import { buildPushContent } from '../../server/services/push/content'
import { safeLinkPath } from '../../server/services/notifications'

describe('push content', () => {
  it('localizes titles and uses only event context', () => {
    const fa = buildPushContent('registration.confirmed', { eventTitle: 'چای روی بام' }, 'fa')
    expect(fa.title).toBe('ثبت‌نام تأیید شد')
    expect(fa.body).toContain('چای روی بام')

    const en = buildPushContent('registration.confirmed', { eventTitle: 'Rooftop tea' }, 'en')
    expect(en.title).toBe('Registration confirmed')
    expect(en.body).toContain('Rooftop tea')
  })

  it('never echoes a private message body or sender, even if a payload contains one', () => {
    const content = buildPushContent(
      'message.received',
      { conversationId: 'c1', body: 'secret message text', senderName: 'Someone' },
      'fa',
    )
    expect(content.body).not.toContain('secret message text')
    expect(content.body).not.toContain('Someone')
    expect(content.body).toContain('پیام خصوصی')
  })

  it('falls back safely for an unknown type and an absent locale', () => {
    const content = buildPushContent('not.a.type', { body: 'leak me' }, null)
    expect(content.title).toBe('اعلان تازه')
    expect(content.body).not.toContain('leak me')
  })

  it('accepts only internal notification links', () => {
    expect(safeLinkPath('/events/tea')).toBe('/events/tea')
    expect(safeLinkPath('//evil.example')).toBeNull()
    expect(safeLinkPath('https://evil.example')).toBeNull()
    expect(safeLinkPath('/\\evil.example')).toBeNull()
    expect(safeLinkPath('/events/tea\nheader: x')).toBeNull()
    expect(safeLinkPath(undefined)).toBeNull()
  })
})
