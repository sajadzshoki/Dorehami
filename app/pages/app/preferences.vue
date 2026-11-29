<script setup lang="ts">
// Display preferences. Both controls act immediately and persist (cookie for
// locale, localStorage for theme) — they are not decorative. The URL is not changed
// on purpose: this is a preference, so the visitor stays put and the cookie follows.
definePageMeta({ layout: 'app' })

const { t, locale } = useI18n()
const colorMode = useColorMode()
const localePath = useLocalePath()
const { isRtl } = useDirection()
const ja = computed(() => locale.value === 'fa')
const { user, authenticated } = useSession()

useSeoMeta({
  title: () => t('meta.app.title'),
  description: () => t('meta.app.description'),
  robots: 'noindex',
})

const themes = computed(() => [
  { value: 'light', label: t('theme.light'), icon: 'sun' as const, swatch: ['bg-canvas', 'bg-raised', 'bg-ink'] },
  {
    value: 'dark',
    label: t('theme.dark'),
    icon: 'moon' as const,
    swatch: ['bg-surface-inverse', 'bg-inverse-raised', 'bg-on-inverse'],
  },
  {
    value: 'system',
    label: t('theme.system'),
    icon: 'system' as const,
    swatch: ['bg-gradient-to-br from-canvas to-surface-inverse', 'bg-raised', 'bg-muted'],
  },
])

const profileFacts = computed(() => [
  { label: t('app.calendarPrefLabel'), value: ja.value ? 'شمسی' : 'Gregorian', icon: 'calendar-day' as const },
  { label: t('common.language'), value: ja.value ? 'فارسی' : 'English', icon: 'globe' as const },
])
</script>

<template>
  <div class="pb-4">
    <header class="max-w-[55ch]">
      <h1 class="text-3xl font-black leading-tight tracking-tight text-ink">{{ t('app.prefsTitle') }}</h1>
      <p class="mt-1.5 text-sm text-muted">{{ t('app.prefsLead') }}</p>
    </header>

    <div class="mt-6 grid gap-4 lg:grid-cols-[1fr_20rem] lg:items-start">
      <div class="flex flex-col gap-4">
        <!-- Theme: visual choices, not a list of radio buttons. -->
        <section class="rounded-xl bg-raised p-4 ring-1 ring-subtle-line/70 sm:p-5" aria-labelledby="theme-heading">
          <h2 id="theme-heading" class="flex items-center gap-2 text-sm font-extrabold text-ink">
            <UiAppIcon name="sun" :size="17" class="text-subtle" />
            {{ t('app.themeLabel') }}
          </h2>
          <p class="mt-0.5 text-xs text-subtle">{{ t('app.themeHint') }}</p>

          <div class="mt-3 grid gap-2.5 sm:grid-cols-3">
            <button
              v-for="theme in themes"
              :key="theme.value"
              type="button"
              class="group rounded-lg border p-2.5 text-start transition-all duration-150"
              :class="
                colorMode.preference === theme.value
                  ? 'border-brand bg-brand-soft shadow-1'
                  : 'border-subtle-line bg-raised hover:border-strong'
              "
              :aria-pressed="colorMode.preference === theme.value"
              @click="colorMode.preference = theme.value"
            >
              <span class="flex gap-1 rounded-md border border-ink/5 p-1" :class="theme.swatch[0]">
                <span class="h-8 flex-1 rounded-sm" :class="theme.swatch[1]" />
                <span class="w-3 rounded-sm" :class="theme.swatch[2]" />
              </span>
              <span class="mt-2 flex items-center justify-between gap-1">
                <span class="text-xs font-bold text-ink">{{ theme.label }}</span>
                <UiAppIcon
                  v-if="colorMode.preference === theme.value"
                  name="check"
                  :size="14"
                  class="text-brand-strong"
                />
              </span>
            </button>
          </div>
        </section>

        <NotificationsPreferencesPanel />

        <UiInstallPrompt />

        <!-- Language -->
        <section class="rounded-xl bg-raised p-4 ring-1 ring-subtle-line/70 sm:p-5" aria-labelledby="language-heading">
          <h2 id="language-heading" class="flex items-center gap-2 text-sm font-extrabold text-ink">
            <UiAppIcon name="globe" :size="17" class="text-subtle" />
            {{ t('app.languageLabel') }}
          </h2>
          <p class="mt-0.5 text-xs text-subtle">{{ t('app.languageHint') }}</p>
          <div class="mt-3">
            <UiAppLocaleSwitcher />
          </div>
        </section>
      </div>

      <!-- Profile summary: the real signed-in identity, or a sign-in action. -->
      <aside class="rounded-xl bg-raised p-5 ring-1 ring-subtle-line/70">
        <div class="flex items-center gap-3">
          <UiAppAvatar :name="user?.displayName || t('app.guest')" size="lg" />
          <div class="min-w-0">
            <p class="truncate text-base font-extrabold text-ink">{{ user?.displayName || t('app.guest') }}</p>
            <p class="text-2xs text-subtle">{{ authenticated ? t('app.signedIn') : t('app.signedOut') }}</p>
          </div>
        </div>
        <dl class="mt-4 flex flex-col gap-2.5">
          <div v-for="fact in profileFacts" :key="fact.label" class="flex items-center justify-between gap-2 text-xs">
            <dt class="flex items-center gap-1.5 text-subtle">
              <UiAppIcon :name="fact.icon" :size="14" />
              {{ fact.label }}
            </dt>
            <dd class="font-bold text-ink">{{ fact.value }}</dd>
          </div>
        </dl>
        <p class="mt-4 rounded-md bg-sunken p-3 text-2xs leading-relaxed text-muted">{{ t('app.profileNote') }}</p>
        <UiAppButton
          :to="localePath(authenticated ? '/me/registrations' : '/login')"
          variant="ghost"
          size="sm"
          block
          class="mt-2 justify-between"
          :icon="isRtl ? 'arrow-right' : 'arrow-left'"
        >
          {{ authenticated ? t('registrations.title') : t('auth.verify') }}
        </UiAppButton>
      </aside>
    </div>
  </div>
</template>
