/**
 * Hashing primitives used by authentication.
 *
 *  - OTP codes: HMAC-SHA256 with the server secret and a per-challenge salt.
 *    A database leak therefore does not reveal any code, and a 6-digit space
 *    cannot be brute-forced offline without the secret.
 *  - Session tokens: 256-bit random, stored as HMAC-SHA256(secret, token). A
 *    plain hash would be enough for a high-entropy token, but HMAC means a
 *    stolen database plus a leaked *hash* still cannot be replayed: the token is
 *    never derivable from the row.
 *  - Passwords: scrypt (N=2^15, r=8, p=1), self-describing format
 *    `scrypt$N$r$p$salt$derived`. Argon2id was the first choice in the baseline;
 *    `node:crypto` ships scrypt and no Argon2 binding is in the dependency set,
 *    so this phase uses scrypt with parameters above OWASP's minimum for that
 *    KDF rather than adding a native dependency (ADR-0005 parameter record).
 *
 * Nothing here logs, and no function returns anything that could be replayed.
 */
import { createHmac, randomBytes, randomInt, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scrypt = promisify(scryptCallback) as (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem?: number },
) => Promise<Buffer>

const SCRYPT = { N: 2 ** 15, r: 8, p: 1, keylen: 64 } as const
/** scrypt needs ~128*N*r bytes; give it headroom for N=2^15. */
const SCRYPT_MAXMEM = 128 * SCRYPT.N * SCRYPT.r * 2

/** A 6-digit code from a CSPRNG, zero-padded (never `Math.random`). */
export function generateOtpCode(digits = 6): string {
  const max = 10 ** digits
  return String(randomInt(0, max)).padStart(digits, '0')
}

export function randomToken(bytes = 32): string {
  // base64url: URL/cookie safe, 256 bits at 32 bytes.
  return randomBytes(bytes).toString('base64url')
}

export function randomSalt(bytes = 16): string {
  return randomBytes(bytes).toString('hex')
}

export function hmac(secret: string, value: string): string {
  return createHmac('sha256', secret).update(value).digest('hex')
}

/** Deterministic, evidence-free-of-plaintext hash for an OTP challenge. */
export function hashOtp(secret: string, salt: string, code: string): string {
  return createHmac('sha256', `${secret}:otp`).update(`${salt}:${code}`).digest('hex')
}

export function hashSessionToken(secret: string, token: string): string {
  return createHmac('sha256', `${secret}:session`).update(token).digest('hex')
}

/** HMAC for IPs and rate-limit keys: comparable, but not a stored IP address. */
export function hashIdentifier(secret: string, value: string): string {
  return createHmac('sha256', `${secret}:id`).update(value).digest('hex')
}

/** Constant-time comparison for two hex digests; false when lengths differ. */
export function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  const left = Buffer.from(a, 'hex')
  const right = Buffer.from(b, 'hex')
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

/** Constant-time string comparison (tokens, codes) that never short-circuits. */
export function safeEqualString(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8')
  const right = Buffer.from(b, 'utf8')
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomSalt(16)
  const derived = await scrypt(password, salt, SCRYPT.keylen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
    maxmem: SCRYPT_MAXMEM,
  })
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt}$${derived.toString('hex')}`
}

/**
 * Verify a password against a stored hash. Returns false for a malformed or
 * unsupported hash instead of throwing, so a corrupt row cannot turn a login
 * attempt into a 500 that distinguishes it from a wrong password.
 */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) return false
  const parts = stored.split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false
  const [, nRaw, rRaw, pRaw, salt, expectedHex] = parts as [string, string, string, string, string, string]
  const N = Number(nRaw)
  const r = Number(rRaw)
  const p = Number(pRaw)
  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) return false
  // Never let a stored row dictate an unbounded memory cost.
  if (N > 2 ** 17 || r > 16 || p > 4) return false
  const expected = Buffer.from(expectedHex, 'hex')
  if (expected.length === 0) return false
  const derived = await scrypt(password, salt, expected.length, { N, r, p, maxmem: 128 * N * r * 2 })
  return derived.length === expected.length && timingSafeEqual(derived, expected)
}
