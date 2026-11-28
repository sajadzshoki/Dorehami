/**
 * Server-side brand identity.
 *
 * The app config lives in `app/config/brand.ts` (a plain module, not a Nuxt
 * auto-import) so server code can read the same single source. The SMS body and
 * the audit metadata use it instead of a hardcoded product name (ADR-0019).
 */
import { brand } from '../../app/config/brand'

export function getBrandServerName(locale: 'fa' | 'en'): string {
  return locale === 'fa' ? brand.nameFa : brand.nameEn
}

export { brand }
