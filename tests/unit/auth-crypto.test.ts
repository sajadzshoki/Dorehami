import { describe, expect, it } from 'vitest'
import {
  generateOtpCode,
  hashIdentifier,
  hashOtp,
  hashPassword,
  hashSessionToken,
  randomSalt,
  randomToken,
  safeEqualHex,
  safeEqualString,
  verifyPassword,
} from '../../server/utils/crypto'

const SECRET = 'unit-test-secret-0123456789abcdef'

describe('OTP and token hashing', () => {
  it('generates six digits from a CSPRNG, zero-padded', () => {
    for (let index = 0; index < 200; index += 1) {
      expect(generateOtpCode()).toMatch(/^\d{6}$/)
    }
    // A shorter code keeps its width rather than dropping leading zeros.
    expect(generateOtpCode(1)).toHaveLength(1)
    expect(generateOtpCode(1)).toMatch(/^\d$/)
  })

  it('never derives the same secret twice', () => {
    expect(randomToken(32)).not.toBe(randomToken(32))
    expect(randomSalt()).not.toBe(randomSalt())
    // 32 bytes of base64url data: 43 characters, no padding.
    expect(randomToken(32)).toMatch(/^[A-Za-z0-9_-]{43}$/)
  })

  it('hashes a code salt-dependently: the row alone cannot be brute-forced', () => {
    const salt = randomSalt()
    const otherSalt = randomSalt()
    const code = '123456'
    expect(hashOtp(SECRET, salt, code)).toBe(hashOtp(SECRET, salt, code))
    expect(hashOtp(SECRET, salt, code)).not.toBe(hashOtp(SECRET, otherSalt, code))
    expect(hashOtp(SECRET, salt, code)).not.toBe(hashOtp('another-secret', salt, code))
    // The digest does not contain the code, and is a full SHA-256 hex string.
    expect(hashOtp(SECRET, salt, code)).toMatch(/^[0-9a-f]{64}$/)
    expect(hashOtp(SECRET, salt, code)).not.toContain(code)
  })

  it('separates purposes so one hash cannot stand in for another', () => {
    const value = 'same-input'
    expect(hashOtp(SECRET, 'salt', value)).not.toBe(hashSessionToken(SECRET, value))
    expect(hashSessionToken(SECRET, value)).not.toBe(hashIdentifier(SECRET, value))
  })

  it('compares digests in constant time and rejects different lengths', () => {
    const digest = hashSessionToken(SECRET, 'token')
    expect(safeEqualHex(digest, hashSessionToken(SECRET, 'token'))).toBe(true)
    expect(safeEqualHex(digest, hashSessionToken(SECRET, 'tokeN'))).toBe(false)
    expect(safeEqualHex(digest, digest.slice(2))).toBe(false)
    expect(safeEqualString('abc', 'abc')).toBe(true)
    expect(safeEqualString('abc', 'abd')).toBe(false)
    expect(safeEqualString('abc', 'abcd')).toBe(false)
  })
})

describe('password hashing (scrypt, ADR-0005 parameters)', () => {
  it('stores a self-describing scrypt hash with a per-password salt', async () => {
    const first = await hashPassword('correct horse battery')
    const second = await hashPassword('correct horse battery')
    expect(first).toMatch(/^scrypt\$32768\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/)
    expect(second).not.toBe(first)
    expect(first).not.toContain('correct horse battery')
  })

  it('verifies only the matching password', async () => {
    const stored = await hashPassword('correct horse battery')
    expect(await verifyPassword('correct horse battery', stored)).toBe(true)
    expect(await verifyPassword('correct horse batterY', stored)).toBe(false)
    expect(await verifyPassword('', stored)).toBe(false)
  })

  it('answers false for missing, malformed or oversized hashes instead of throwing', async () => {
    expect(await verifyPassword('anything', null)).toBe(false)
    expect(await verifyPassword('anything', '')).toBe(false)
    expect(await verifyPassword('anything', 'plaintext')).toBe(false)
    expect(await verifyPassword('anything', 'scrypt$1$1$1$salt$')).toBe(false)
    // A row claiming an absurd cost must not be able to exhaust memory.
    expect(await verifyPassword('anything', `scrypt$${2 ** 20}$8$1$00ff$${'0'.repeat(128)}`)).toBe(false)
    expect(await verifyPassword('anything', 'scrypt$32768$8$1$00ff$not-hex')).toBe(false)
  })
})
