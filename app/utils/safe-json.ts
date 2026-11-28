/**
 * Serialize JSON for an inline `<script type="application/ld+json">` block.
 *
 * `JSON.stringify` is not HTML-safe: a title such as `</script><script>…`
 * terminates the script element and executes. Escaping `<`, `>` and `&` as
 * `\u003c`, `\u003e` and `\u0026` keeps the value a valid JSON string while the
 * HTML parser can no longer see a closing tag. U+2028/U+2029 are escaped too so
 * the output is also safe if it is ever evaluated as JavaScript.
 */
export function serializeJsonLd(value: unknown): string {
  return (JSON.stringify(value) ?? 'null')
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}
