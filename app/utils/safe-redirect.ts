/**
 * Only same-origin paths are accepted as a post-login destination (T-21).
 *
 * `//evil.example` and `/\evil.example` are protocol-relative in at least one
 * browser's URL parser, and control characters can truncate a `Location`
 * header. Everything else is kept as a path, capped to a sane length.
 */
export function safeRedirect(value: unknown, fallback = '/'): string {
  if (typeof value !== 'string') return fallback
  if (!value.startsWith('/') || value.startsWith('//')) return fallback
  const hasControl = [...value].some((character) => {
    const code = character.codePointAt(0) ?? 0
    return code <= 0x1f || code === 0x7f
  })
  if (value.includes('\\') || /%5c/i.test(value) || hasControl) return fallback
  if (value.startsWith('/login') || value.startsWith('/\\')) return fallback
  return value.slice(0, 300)
}
