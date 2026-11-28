/**
 * Search normalization (ADR-0010, I18N-AND-DATE §3).
 *
 * Persian text reaches the server in several visually identical spellings. If
 * they are compared literally, a user typing «کوه» never finds «كوه» and a
 * ZWNJ compound never matches the spaced form. Everything written to
 * `events.search_text` and every query term go through this one function, so the
 * comparison is on a canonical form.
 *
 * The query shape is `ILIKE '%term%'` per whitespace-separated term (AND), which
 * is what the MVP corpus needs; pg_trgm/tsvector extensions are deliberately not
 * required (ADR-0010's revisit triggers are measured, not assumed).
 */
const PERSIAN_YEH = /\u064a/g // Arabic yeh
const PERSIAN_KAF = /\u0643/g // Arabic kaf
const ZWNJ = /[\u200c\u200d]/g
const HARAKAT = /[\u064b-\u065f\u0670]/g

export function normalizeSearch(value: string): string {
  return value
    .normalize('NFKC')
    .replace(PERSIAN_YEH, '\u06cc')
    .replace(PERSIAN_KAF, '\u06a9')
    .replace(ZWNJ, ' ')
    .replace(HARAKAT, '')
    .replace(/\u0623|\u0625|\u0622|\u0671/g, '\u0627')
    .replace(/\u0629/g, '\u0647')
    .replace(/\u0624/g, '\u0648')
    .replace(/\u0626/g, '\u06cc')
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

export function buildSearchText(...parts: (string | null | undefined)[]): string {
  return normalizeSearch(parts.filter((part): part is string => Boolean(part)).join(' '))
}

/** Terms to AND together; a query that normalizes to nothing matches nothing. */
export function searchTerms(query: string): string[] {
  const normalized = normalizeSearch(query)
  return normalized ? normalized.split(' ').filter(Boolean).slice(0, 8) : []
}
