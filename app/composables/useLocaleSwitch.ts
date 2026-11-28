// Locale switching that preserves the current page (AC-PLAT 19) and keeps the
// interface direction correct without a client-side flip flash.
interface LocaleOption {
  code: string
  label: string
  to: string
  current: boolean
}

export function useLocaleSwitch() {
  const { locale, locales, t } = useI18n()
  const switchLocalePath = useSwitchLocalePath()

  const options = computed<LocaleOption[]>(() =>
    locales.value.map((entry) => {
      const code = typeof entry === 'string' ? entry : entry.code
      const label = typeof entry === 'string' ? entry : (entry.name ?? entry.code)
      return { code, label, to: switchLocalePath(code as 'fa' | 'en'), current: locale.value === code }
    }),
  )

  /** Switch to `code` on the equivalent URL. */
  async function switchTo(code: string) {
    const path = switchLocalePath(code as 'fa' | 'en')
    if (path) await navigateTo(path)
  }

  const labelFor = (code: string) => (code === 'fa' ? t('common.persian') : t('common.english'))

  return { locale, options, switchTo, labelFor }
}
