// Direction is an output of the locale, never a component decision. Layouts use
// logical CSS properties (ms-/me-/ps-/pe-/start-/end-), so this only has to set
// the document attributes correctly on the server.
export function useDirection() {
  const { locale, locales } = useI18n()
  const dir = computed(() => {
    const entry = locales.value.find((item) => (typeof item === 'string' ? item : item.code) === locale.value)
    return typeof entry === 'object' && entry?.dir ? entry.dir : locale.value === 'fa' ? 'rtl' : 'ltr'
  })
  const isRtl = computed(() => dir.value === 'rtl')
  return { dir, isRtl }
}
