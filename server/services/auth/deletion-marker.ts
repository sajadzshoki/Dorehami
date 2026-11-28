/**
 * Short-lived proof that the account owner completed an OTP re-authentication
 * for a destructive action (account deletion).
 *
 * Shape: `<payload>.<signature>` where payload is base64url(`userId:expiresAtMs`)
 * and the signature is HMAC-SHA256 with the session secret. It is bound to one
 * user id and expires in ten minutes, so:
 *  - it cannot be copied to another account (the id is inside the signed payload);
 *  - it cannot be replayed after deletion completes (the account is gone and the
 *    session it was issued under no longer exists);
 *  - it is not a credential for anything but this one confirmation.
 */
import type { AppConfig } from '../../utils/config'
import { hmac, safeEqualHex } from '../../utils/crypto'
import { sessionSecret } from './sessions'

export const DELETE_REAUTH_COOKIE = 'dorehami_delete_reauth'
const TTL_SECONDS = 10 * 60

export function signDeleteMarker(config: AppConfig, userId: string): { value: string; maxAge: number } {
  const expiresAt = Date.now() + TTL_SECONDS * 1000
  const payload = Buffer.from(`${userId}:${expiresAt}`).toString('base64url')
  const signature = hmac(sessionSecret(config), `delete:${payload}`)
  return { value: `${payload}.${signature}`, maxAge: TTL_SECONDS }
}

/** True only for an unexpired marker signed for exactly this user. */
export function verifyDeleteMarker(config: AppConfig, userId: string, value: string | undefined): boolean {
  if (!value) return false
  const [payload, signature] = value.split('.')
  if (!payload || !signature) return false
  const expected = hmac(sessionSecret(config), `delete:${payload}`)
  if (!safeEqualHex(expected, signature)) return false
  const [markerUser, expiresAt] = Buffer.from(payload, 'base64url').toString('utf8').split(':')
  if (markerUser !== userId) return false
  const expiry = Number(expiresAt)
  return Number.isFinite(expiry) && expiry > Date.now()
}
