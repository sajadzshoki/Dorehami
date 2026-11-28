/**
 * API error envelope (API-CONTRACTS §4).
 *
 * One class, one shape, stable machine-readable codes. Handlers throw
 * `apiError(...)`; a Nitro error handler turns it into
 * `{ error: { code, message, details, requestId } }` with a localized message
 * key so the client can translate without parsing English.
 *
 * Messages sent to the client are **message keys**, never internal text: a stack
 * trace, a SQL fragment or a provider response must not escape (SECURITY-BASELINE
 * §1/§8). The human string is resolved by the client from i18n.
 */
export type ApiErrorCode =
  | 'VALIDATION_FAILED'
  | 'INVALID_FILTER'
  | 'UNAUTHENTICATED'
  | 'OTP_EXPIRED'
  | 'OTP_INVALID'
  | 'OTP_LOCKED'
  | 'OTP_COOLDOWN'
  | 'OTP_NOT_FOUND'
  | 'FORBIDDEN'
  | 'ACCOUNT_SUSPENDED'
  | 'ACCOUNT_DELETION_PENDING'
  | 'ACCOUNT_DELETED'
  | 'PASSWORD_INVALID'
  | 'PASSWORD_NOT_SET'
  | 'NOT_FOUND'
  | 'INVALID_STATE_TRANSITION'
  | 'EVENT_FULL'
  | 'ALREADY_REGISTERED'
  | 'REGISTRATION_CLOSED'
  | 'CAPACITY_BELOW_REGISTRATIONS'
  | 'REVISION_CONFLICT'
  | 'ORGANIZER_SUSPENDED'
  | 'PAYLOAD_TOO_LARGE'
  | 'RATE_LIMITED'
  | 'PROVIDER_UNAVAILABLE'
  | 'SERVICE_UNAVAILABLE'
  | 'INTERNAL'

export interface ApiErrorDetails {
  fields?: Record<string, string>
  retryAfter?: number
  [key: string]: unknown
}

export class ApiError extends Error {
  readonly statusCode: number
  readonly code: ApiErrorCode
  readonly details: ApiErrorDetails | null
  /** i18n key the client resolves; `errors.<code>` by default. */
  readonly messageKey: string

  constructor(statusCode: number, code: ApiErrorCode, details: ApiErrorDetails | null = null) {
    // The Error message stays internal; it is never serialized to the client.
    super(code)
    this.name = 'ApiError'
    this.statusCode = statusCode
    this.code = code
    this.details = details
    this.messageKey = `errors.${code}`
  }
}

export const apiError = (statusCode: number, code: ApiErrorCode, details: ApiErrorDetails | null = null): ApiError =>
  new ApiError(statusCode, code, details)

export const unauthenticated = () => apiError(401, 'UNAUTHENTICATED')
export const forbidden = () => apiError(403, 'FORBIDDEN')
export const notFound = () => apiError(404, 'NOT_FOUND')
export const validationFailed = (fields: Record<string, string>) => apiError(400, 'VALIDATION_FAILED', { fields })
export const rateLimited = (retryAfter: number) => apiError(429, 'RATE_LIMITED', { retryAfter })
export const providerUnavailable = () => apiError(502, 'PROVIDER_UNAVAILABLE')

/** Stable codes that are safe to return as-is; anything else becomes INTERNAL. */
const SAFE_PASSTHROUGH = new Set<ApiErrorCode>([
  'VALIDATION_FAILED',
  'INVALID_FILTER',
  'UNAUTHENTICATED',
  'OTP_EXPIRED',
  'OTP_INVALID',
  'OTP_LOCKED',
  'OTP_COOLDOWN',
  'OTP_NOT_FOUND',
  'FORBIDDEN',
  'ACCOUNT_SUSPENDED',
  'ACCOUNT_DELETION_PENDING',
  'ACCOUNT_DELETED',
  'PASSWORD_INVALID',
  'PASSWORD_NOT_SET',
  'NOT_FOUND',
  'INVALID_STATE_TRANSITION',
  'EVENT_FULL',
  'ALREADY_REGISTERED',
  'REGISTRATION_CLOSED',
  'CAPACITY_BELOW_REGISTRATIONS',
  'REVISION_CONFLICT',
  'ORGANIZER_SUSPENDED',
  'PAYLOAD_TOO_LARGE',
  'RATE_LIMITED',
  'PROVIDER_UNAVAILABLE',
  'SERVICE_UNAVAILABLE',
])

/**
 * Normalize any thrown value for the wire. Unknown errors become `INTERNAL`
 * with a generic message, so an ORM/driver message cannot leak through.
 */
export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  return apiError(500, 'INTERNAL')
}

export function isSafeCode(code: string): code is ApiErrorCode {
  return SAFE_PASSTHROUGH.has(code as ApiErrorCode)
}

/** Country calling codes accepted for phone login (D-09: Iran, +98). */
export const PHONE_COUNTRY_CODES = ['98'] as const
export const DEFAULT_PHONE_COUNTRY_CODE = '98'
