/**
 * Phone normalization (D-09: Iran, +98/E.164).
 *
 * Accepted inputs, all normalized to `+98XXXXXXXXXX`:
 *   +989121234567 · 00989121234567 · 989121234567 · 09121234567 · 9121234567
 *
 * The Persian and Arabic-Indic digit forms are accepted too, because a phone
 * keyboard in the Persian UI may produce them; they are folded to ASCII before
 * parsing. Anything else is rejected — the caller turns `null` into a
 * `VALIDATION_FAILED` with a message key, never an echo of the input.
 */
const PERSIAN_DIGITS = /[۰-۹]/g
const ARABIC_DIGITS = /[٠-٩]/g

export function foldDigits(value: string): string {
  return value
    .replace(PERSIAN_DIGITS, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(ARABIC_DIGITS, (digit) => String(digit.charCodeAt(0) - 0x0660))
}

/** Iranian mobile numbers start with 9 and are 10 digits after the country code. */
const NATIONAL_MOBILE = /^9\d{9}$/

export function normalizePhone(input: string): string | null {
  const digits = foldDigits(input).replace(/[\s\-().]/g, '')
  if (!/^\+?\d{8,16}$/.test(digits)) return null

  let national: string
  if (digits.startsWith('+98')) national = digits.slice(3)
  else if (digits.startsWith('0098')) national = digits.slice(4)
  else if (digits.startsWith('98') && digits.length === 12) national = digits.slice(2)
  else if (digits.startsWith('0')) national = digits.slice(1)
  else national = digits

  if (!NATIONAL_MOBILE.test(national)) return null
  return `+98${national}`
}

/** Display form for the account owner: `۰۹۱۲…` in Persian, `+98…` in English. */
export function formatPhone(phone: string, locale: 'fa' | 'en'): string {
  const national = phone.replace(/^\+98/, '0')
  if (locale === 'fa') return foldToPersian(national)
  return phone
}

export function foldToPersian(value: string): string {
  return value.replace(/[0-9]/g, (digit) => String.fromCharCode(0x06f0 + Number(digit)))
}

/** Masked form for any log or UI surface that is not the owner: `+98•••••4567`. */
export function maskPhone(phone: string): string {
  return `${phone.slice(0, 4)}•••••${phone.slice(-2)}`
}
