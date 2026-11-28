// Brand identity as runtime configuration (ADR-0019). Components never contain
// the product name as a literal: they call `useBrand()` so a re-skin or rename is
// a configuration change.
export function useBrand() {
  const { public: publicConfig } = useRuntimeConfig()
  const { locale } = useI18n()

  const brand = publicConfig.brand

  /** Product name in the active locale's script. */
  const name = computed(() => (locale.value === 'fa' ? brand.nameFa : brand.nameEn))
  const tagline = computed(() => (locale.value === 'fa' ? brand.taglineFa : brand.taglineEn))
  const message = computed(() => (locale.value === 'fa' ? brand.messageFa : brand.messageEn))

  return { brand, name, tagline, message }
}
