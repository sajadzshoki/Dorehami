<script setup lang="ts">
// Authenticated application shell.
//
// IMPORTANT: this is a *shell preview* for Phase 2 — there is no authentication in
// this build (that is Phase 3). The page states this in visible copy, and no data
// is fetched or stored. The layout exists so the authenticated chrome (sidebar,
// top bar, mobile tabs) is designed, built, and reviewed before auth lands.
const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const { name } = useBrand()

const sections = computed(() => [
  { id: 'overview', label: t('app.overview'), to: localePath('/app'), icon: 'discover' as const },
  { id: 'preferences', label: t('app.preferences'), to: localePath('/app/preferences'), icon: 'settings' as const },
])

const isActive = (to: string) => route.path === to
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-canvas">
    <a
      href="#app-content"
      class="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-sm focus:bg-raised focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:shadow-2"
    >
      {{ t('nav.skipToContent') }}
    </a>

    <header class="border-b border-subtle-line bg-raised">
      <div class="page-container flex h-[var(--layout-header)] items-center gap-3">
        <LayoutAppLogo size="sm" />
        <span
          class="flex items-center gap-1.5 rounded-pill bg-brand-soft px-2.5 py-1 text-2xs font-bold text-brand-strong"
        >
          <span class="size-1.5 rounded-pill bg-brand" aria-hidden="true" />
          {{ t('app.preview') }}
        </span>
        <div class="ms-auto flex items-center gap-1.5">
          <UiAppLocaleSwitcher class="hidden sm:flex" />
          <UiAppThemeToggle />
          <NuxtLink
            :to="localePath('/')"
            class="ms-1 hidden h-10 items-center gap-2 rounded-sm px-3 text-sm font-medium text-muted hover:bg-sunken hover:text-ink sm:inline-flex"
          >
            <UiAppIcon :name="$i18n.locale === 'fa' ? 'arrow-right' : 'arrow-left'" :size="16" />
            {{ t('app.backToSite') }}
          </NuxtLink>
          <UiAppAvatar name="سارا احمدی" size="sm" class="ms-1" />
        </div>
      </div>
    </header>

    <div class="page-container flex-1 py-6 lg:py-8">
      <div class="grid gap-6 lg:grid-cols-[16rem_1fr]">
        <!-- Desktop navigation. Hidden below lg, where the bottom tabs take over. -->
        <nav :aria-label="t('app.shellLabel')" class="hidden lg:block">
          <p class="px-3 text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-subtle">
            {{ name }} · {{ t('app.preview') }}
          </p>
          <ul class="mt-3 flex flex-col gap-1">
            <li v-for="section in sections" :key="section.id">
              <NuxtLink
                :to="section.to"
                :aria-current="isActive(section.to) ? 'page' : undefined"
                class="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-semibold"
                :class="
                  isActive(section.to) ? 'bg-accent-soft text-brand' : 'text-muted hover:bg-sunken hover:text-ink'
                "
              >
                <UiAppIcon :name="section.icon" :size="18" />
                {{ section.label }}
              </NuxtLink>
            </li>
          </ul>
        </nav>

        <main id="app-content" tabindex="-1">
          <UiAppAlert tone="info" :title="t('app.preview')" class="mb-5">{{ t('app.previewNote') }}</UiAppAlert>
          <slot />
        </main>
      </div>
    </div>

    <!-- Mobile tab bar for the authenticated shell (two sections + back to site). -->
    <nav
      :aria-label="t('app.shellLabel')"
      class="fixed inset-x-0 bottom-0 z-40 border-t border-subtle-line bg-raised/96 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm lg:hidden"
    >
      <ul class="grid grid-cols-3">
        <li v-for="section in sections" :key="section.id">
          <NuxtLink
            :to="section.to"
            :aria-current="isActive(section.to) ? 'page' : undefined"
            class="flex h-[var(--layout-bottom-nav)] flex-col items-center justify-center gap-1 text-2xs font-medium"
            :class="isActive(section.to) ? 'text-brand' : 'text-muted'"
          >
            <UiAppIcon :name="section.icon" :size="20" />
            {{ section.label }}
          </NuxtLink>
        </li>
        <li>
          <NuxtLink
            :to="localePath('/')"
            class="flex h-[var(--layout-bottom-nav)] flex-col items-center justify-center gap-1 text-2xs font-medium text-muted"
          >
            <UiAppIcon name="globe" :size="20" />
            {{ t('app.backToSite') }}
          </NuxtLink>
        </li>
      </ul>
    </nav>

    <UiAppToaster />
  </div>
</template>
