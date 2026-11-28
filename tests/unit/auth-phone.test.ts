import { describe, expect, it } from 'vitest'
import { foldDigits, foldToPersian, formatPhone, maskPhone, normalizePhone } from '../../server/services/auth/phone'

// D-09: every accepted spelling of an Iranian mobile number becomes one E.164
// value, so "same phone" is a database fact rather than a string comparison.
describe('phone normalization', () => {
  it('accepts every documented spelling of the same number', () => {
    for (const input of ['+989121234567', '00989121234567', '989121234567', '09121234567', '9121234567']) {
      expect(normalizePhone(input)).toBe('+989121234567')
    }
  })

  it('ignores spaces, dashes, dots and parentheses', () => {
    expect(normalizePhone(' 0912 123 4567 ')).toBe('+989121234567')
    expect(normalizePhone('0912-123-4567')).toBe('+989121234567')
    expect(normalizePhone('(0912) 123.4567')).toBe('+989121234567')
  })

  it('folds Persian and Arabic-Indic digits before parsing', () => {
    expect(normalizePhone('۰۹۱۲۱۲۳۴۵۶۷')).toBe('+989121234567')
    expect(normalizePhone('٠٩١٢١٢٣٤٥٦٧')).toBe('+989121234567')
    expect(foldDigits('۱۲۳۴٥٦')).toBe('123456')
  })

  it('rejects anything that is not an Iranian mobile number', () => {
    for (const input of [
      '',
      '12345',
      'not-a-number',
      '0912123456', // nine national digits
      '091212345678', // eleven national digits
      '08121234567', // landline
      '+15551234567', // another country
      '0912+1234567',
      '0912 123 4567 ext 9',
    ]) {
      expect(normalizePhone(input)).toBeNull()
    }
  })

  it('never treats a leading-zero-free landline-form number as a mobile', () => {
    // `8121234567` has the right length but does not start with 9.
    expect(normalizePhone('8121234567')).toBeNull()
  })

  it('formats for display without changing the stored value', () => {
    expect(formatPhone('+989121234567', 'fa')).toBe('۰۹۱۲۱۲۳۴۵۶۷')
    expect(formatPhone('+989121234567', 'en')).toBe('+989121234567')
    expect(foldToPersian('0912')).toBe('۰۹۱۲')
  })

  it('masks a number for logs and non-owner surfaces', () => {
    const masked = maskPhone('+989121234567')
    expect(masked).toBe('+989•••••67')
    expect(masked).not.toContain('9121234')
  })
})
