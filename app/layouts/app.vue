<script setup lang="ts">
// Authenticated application shell.
//
// The public header, footer and mobile island are the SAME components used by
// every public route. Account pages add a desktop sidebar; they do not swap in a
// second navigation pattern. That is what keeps the bottom bar's dimensions and
// active-state geometry stable while moving between /app, /notifications and the
// public pages.
const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const { name } = useBrand()

const sections = computed(() => [
  { id: 'overview', label: t('app.overview'), to: localePath('/app'), icon: 'discover' as const },
  {
    id: 'notifications',
    label: t('notifications.nav'),
    to: localePath('/notifications'),
    icon: 'bell' as const,
  },
  { id: 'preferences', label: t('app.preferences'), to: localePath('/app/preferences'), icon: 'settings' as const },
])

const isActive = (to: string) => route.path === to
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-canvas">
    <a
      href="#app-content"
      class="sr-only start-4 focus:not-sr-only focus:fixed focus:top-4 focus:z-50 focus:rounded-sm focus:bg-raised focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:shadow-2"
    >
      {{ t('nav.skipToContent') }}
    </a>

    <LayoutAppHeader />
    <LayoutOfflineBanner />

    <div class="page-container flex-1 py-6 pb-[var(--layout-bottom-offset)] sm:py-8 lg:pb-8">
      <div class="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <!-- Desktop account navigation. Below lg the shared island is the only
             navigation; there is no route-specific mobile bar. -->
        <nav :aria-label="t('app.shellLabel')" class="hidden lg:block">
          <div class="lg:sticky lg:top-[calc(var(--layout-header)+1rem)]">
            <p class="px-3 text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-subtle">
              {{ name }} · {{ t('app.shellLabel') }}
            </p>
            <ul class="mt-3 flex flex-col gap-1">
              <li v-for="section in sections" :key="section.id">
                <NuxtLink
                  :to="section.to"
                  :aria-current="isActive(section.to) ? 'page' : undefined"
                  class="flex min-h-11 items-center gap-3 rounded-md px-3 py-2.5 text-sm font-semibold"
                  :class="
                    isActive(section.to) ? 'bg-accent-soft text-brand' : 'text-muted hover:bg-sunken hover:text-ink'
                  "
                >
                  <UiAppIcon :name="section.icon" :size="18" />
                  {{ section.label }}
                </NuxtLink>
              </li>
            </ul>
          </div>
        </nav>

        <main id="app-content" tabindex="-1" class="min-w-0">
          <slot />
        </main>
      </div>
    </div>

    <LayoutAppFooter />
    <LayoutAppBottomNav />
    <UiAppToaster />
  </div>
</template>
