import { describe, expect, it } from 'vitest'
import {
  accountDeleteSchema,
  bioSchema,
  displayNameSchema,
  interestsUpdateSchema,
  onboardingSchema,
  otpCodeSchema,
  otpRequestSchema,
  passwordChangeSchema,
  passwordLoginSchema,
  passwordSetSchema,
  privacyUpdateSchema,
  profileUpdateSchema,
} from '../../server/services/auth/validation'

// These schemas are the first line of defence: a payload the route accepts is a
// payload the services may assume is well-formed. The properties pinned here are
// the ones that would be security bugs if they silently changed — unknown keys
// rejected (no `userId`/`role` smuggling), markup refused, and code/phone shaping.
describe('identity schemas', () => {
  it('rejects unknown fields rather than stripping them', () => {
    expect(profileUpdateSchema.safeParse({ displayName: 'A', userId: 'x' }).success).toBe(false)
    expect(profileUpdateSchema.safeParse({ isPlatformAdmin: true }).success).toBe(false)
    expect(privacyUpdateSchema.safeParse({ profileVisibility: 'public', status: 'active' }).success).toBe(false)
    expect(otpRequestSchema.safeParse({ phone: '09121234567', code: '123456' }).success).toBe(false)
    expect(accountDeleteSchema.safeParse({ confirmation: 'delete', password: 'x', anonymize: true }).success).toBe(
      false,
    )
  })

  it('trims the display name, bounds it at 60 and refuses markup', () => {
    expect(displayNameSchema.parse('  سارا  ')).toBe('سارا')
    expect(displayNameSchema.safeParse('').success).toBe(false)
    expect(displayNameSchema.safeParse('   ').success).toBe(false)
    expect(displayNameSchema.safeParse('a'.repeat(60)).success).toBe(true)
    expect(displayNameSchema.safeParse('a'.repeat(61)).success).toBe(false)
    for (const markup of ['<b>x</b>', 'a > b', 'a < b', '<script>']) {
      expect(displayNameSchema.safeParse(markup).success).toBe(false)
    }
  })

  it('treats an empty bio as null and bounds it at 500', () => {
    expect(bioSchema.parse('')).toBeNull()
    expect(bioSchema.parse('   ')).toBeNull()
    expect(bioSchema.parse('  hello  ')).toBe('hello')
    expect(bioSchema.parse(null)).toBeNull()
    expect(bioSchema.safeParse('a'.repeat(500)).success).toBe(true)
    expect(bioSchema.safeParse('a'.repeat(501)).success).toBe(false)
  })

  it('normalizes OTP codes to exactly six ASCII digits', () => {
    expect(otpCodeSchema.parse('123456')).toBe('123456')
    expect(otpCodeSchema.parse(' 123 456 ')).toBe('123456')
    expect(otpCodeSchema.parse('۱۲۳۴۵۶')).toBe('123456')
    expect(otpCodeSchema.parse('١٢٣٤٥٦')).toBe('123456')
    // Letters are stripped, so the length check is what rejects them.
    expect(otpCodeSchema.safeParse('12345').success).toBe(false)
    expect(otpCodeSchema.safeParse('1234567').success).toBe(false)
    expect(otpCodeSchema.safeParse('abcdef').success).toBe(false)
  })

  it('bounds the phone field without interpreting it (the service normalizes)', () => {
    expect(otpRequestSchema.safeParse({ phone: '09121234567' }).success).toBe(true)
    expect(otpRequestSchema.safeParse({ phone: '12345' }).success).toBe(false)
    expect(otpRequestSchema.safeParse({ phone: '0'.repeat(25) }).success).toBe(false)
  })

  it('enforces the 0–10 interest bound and the onboarding minimum', () => {
    expect(interestsUpdateSchema.safeParse({ interests: [] }).success).toBe(true)
    expect(interestsUpdateSchema.safeParse({ interests: ['music'] }).success).toBe(true)
    expect(interestsUpdateSchema.safeParse({ interests: Array.from({ length: 10 }, () => 'x') }).success).toBe(true)
    expect(interestsUpdateSchema.safeParse({ interests: Array.from({ length: 11 }, () => 'x') }).success).toBe(false)
    expect(onboardingSchema.safeParse({ displayName: 'A', interests: [] }).success).toBe(false)
    expect(onboardingSchema.safeParse({ displayName: 'A', interests: ['music'], city: 'tehran' }).success).toBe(true)
  })

  it('requires a password of at least ten characters and a literal confirmation', () => {
    expect(passwordSetSchema.safeParse({ password: '123456789' }).success).toBe(false)
    expect(passwordSetSchema.safeParse({ password: '1234567890' }).success).toBe(true)
    expect(passwordSetSchema.safeParse({ password: 'a'.repeat(201) }).success).toBe(false)
    expect(passwordChangeSchema.safeParse({ currentPassword: '', newPassword: '1234567890' }).success).toBe(false)
    expect(passwordLoginSchema.safeParse({ phone: '09121234567', password: 'x' }).success).toBe(true)
    expect(accountDeleteSchema.safeParse({ confirmation: 'DELETE' }).success).toBe(false)
    expect(accountDeleteSchema.safeParse({ confirmation: 'delete' }).success).toBe(true)
  })

  it('accepts only the three visibility values', () => {
    for (const value of ['public', 'participants-only', 'hidden']) {
      expect(privacyUpdateSchema.safeParse({ profileVisibility: value }).success).toBe(true)
    }
    for (const value of ['everyone', 'private', 'PUBLIC', '']) {
      expect(privacyUpdateSchema.safeParse({ profileVisibility: value }).success).toBe(false)
    }
  })
})
