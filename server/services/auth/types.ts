/**
 * Shared types for the identity slice.
 *
 * These are the only shapes that cross the service boundary. Nothing here holds
 * a raw OTP code, a session token or a password after the call that created it.
 */
import type { AppConfig } from '../../utils/config'

/** The view of an account that the client is allowed to see about itself. */
export interface SelfUser {
  id: string
  phone: string | null
  displayName: string
  bio: string | null
  city: { id: string; slug: string; nameFa: string; nameEn: string } | null
  locale: 'fa' | 'en'
  interests: string[]
  profileVisibility: 'public' | 'participants-only' | 'hidden'
  attendeeListVisibility: 'public' | 'participants-only' | 'hidden'
  /** False until the onboarding form has been completed once. */
  onboarded: boolean
  hasPassword: boolean
  isPlatformAdmin: boolean
  createdAt: string
}

/**
 * A profile as seen by *another* user. Deliberately narrower than `SelfUser`:
 * no phone, no locale preference, no password state, no admin flag, no session
 * data. Whether the row is returned at all depends on `profileVisibility`.
 */
export interface PublicProfile {
  id: string
  displayName: string
  bio: string | null
  city: { slug: string; nameFa: string; nameEn: string } | null
  /** Categories only; someone's interest list is not otherwise inferable. */
  interests: string[]
  isSelf: boolean
}

export interface IssuedSession {
  userId: string
  /** The bearer token. Returned exactly once, to be set as a cookie. */
  token: string
  sessionId: string
  expiresAt: Date
  idleExpiresAt: Date
}

export interface AuthenticatedRequest {
  user: {
    id: string
    status: string
    isPlatformAdmin: boolean
  }
  session: {
    id: string
    expiresAt: Date
    idleExpiresAt: Date
  }
}

export interface RequestContext {
  config: AppConfig
  /** Client IP as seen by the server; hashed before storage or comparison. */
  ip: string
  userAgent: string
  /** Interface locale for the SMS text and the audit metadata only. */
  locale: 'fa' | 'en'
  /**
   * Overrides the wall clock. Tests use it to prove expiry and cooldown without
   * sleeping; production never sets it.
   */
  now?: () => Date
}
