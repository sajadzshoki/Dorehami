<script setup lang="ts">
definePageMeta({ layout: 'app' })

const { t } = useI18n()
const colorMode = useColorMode()

useSeoMeta({
  title: () => t('meta.app.title'),
  description: () => t('meta.app.description'),
  robots: 'noindex',
})

// Both controls act immediately and persist (cookie for locale, localStorage for
// theme) — they are not decorative. The URL is not changed on purpose: this is a
// preference, so the user stays put and the locale cookie follows them.
const themes = computed(() => [
  { value: 'light', label: t('theme.light') },
  { value: 'dark', label: t('theme.dark') },
  { value: 'system', label: t('theme.system') },
])
</script>

<template>
  <div>
    <header class="max-w-[55ch]">
      <h1 class="text-3xl font-semibold text-ink">{{ t('app.prefsTitle') }}</h1>
      <p class="mt-2 text-muted">{{ t('app.prefsLead') }}</p>
    </header>

    <div class="mt-8 max-w-xl rounded-lg border border-subtle-line bg-raised p-5">
      <div class="flex flex-col gap-6">
        <div>
          <p class="text-sm font-medium text-ink">{{ t('app.languageLabel') }}</p>
          <p class="mb-2 text-xs text-subtle">{{ t('app.languageHint') }}</p>
          <UiAppLocaleSwitcher />
        </div>

        <div>
          <p class="text-sm font-medium text-ink">{{ t('app.themeLabel') }}</p>
          <p class="mb-2 text-xs text-subtle">{{ t('app.themeHint') }}</p>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="theme in themes"
              :key="theme.value"
              type="button"
              class="h-10 rounded-sm border px-3 text-sm font-medium"
              :class="
                colorMode.preference === theme.value
                  ? 'border-accent bg-accent-soft text-brand'
                  : 'border-strong bg-raised text-ink hover:bg-sunken'
              "
              :aria-pressed="colorMode.preference === theme.value"
              @click="colorMode.preference = theme.value"
            >
              {{ theme.label }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
