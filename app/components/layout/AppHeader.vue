<script setup lang="ts">
// Public header: desktop navigation, language and theme controls, and a mobile
// menu. Every destination is a real route (no dead links), the current page is
// marked with `aria-current`, and the mobile panel is a disclosure with proper
// expanded state rather than a hidden div.
import { primaryNav, secondaryNav } from '~/config/navigation'

const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()

const mobileOpen = ref(false)
const menuButton = ref<HTMLButtonElement | null>(null)
const allNav = computed(() => [...primaryNav, ...secondaryNav])

const isActive = (to: string) => route.path === localePath(to) || route.path.startsWith(`${localePath(to)}/`)

// Close the mobile panel on navigation and return focus to its trigger.
watch(
  () => route.fullPath,
  () => {
    if (!mobileOpen.value) return
    mobileOpen.value = false
    menuButton.value?.focus()
  },
)

function onEscape(event: KeyboardEvent) {
  if (event.key === 'Escape' && mobileOpen.value) {
    mobileOpen.value = false
    menuButton.value?.focus()
  }
}
</script>

<template>
  <header class="sticky top-0 z-40 border-b border-subtle-line bg-canvas/92 backdrop-blur-sm">
    <div class="page-container flex h-[var(--layout-header)] items-center gap-3">
      <LayoutAppLogo />

      <nav :aria-label="t('nav.label')" class="hidden items-center gap-1 md:flex">
        <NuxtLink
          v-for="item in allNav"
          :key="item.to"
          :to="localePath(item.to)"
          :aria-current="isActive(item.to) ? 'page' : undefined"
          class="rounded-sm px-3 py-2 text-sm font-medium transition-colors duration-[var(--duration-fast)] hover:bg-sunken"
          :class="isActive(item.to) ? 'text-brand' : 'text-muted'"
        >
          {{ t(item.labelKey) }}
        </NuxtLink>
      </nav>

      <div class="ms-auto flex items-center gap-1.5">
        <UiAppLocaleSwitcher class="hidden sm:flex" />
        <UiAppThemeToggle />

        <NuxtLink
          :to="localePath('/app')"
          class="hidden h-10 items-center rounded-sm border border-strong px-3 text-sm font-medium text-ink hover:bg-sunken sm:inline-flex"
        >
          {{ t('app.preview') }}
        </NuxtLink>

        <button
          ref="menuButton"
          type="button"
          class="grid size-10 place-items-center rounded-sm text-ink hover:bg-sunken md:hidden"
          :aria-expanded="mobileOpen"
          aria-controls="mobile-menu"
          :aria-label="mobileOpen ? t('nav.closeMenu') : t('nav.openMenu')"
          @click="mobileOpen = !mobileOpen"
          @keydown="onEscape"
        >
          <LayoutAppIcon :name="mobileOpen ? 'close' : 'menu'" :size="20" />
        </button>
      </div>
    </div>

    <!-- Mobile disclosure: an in-flow panel, so no focus is lost when it opens. -->
    <Transition
      enter-active-class="transition duration-[var(--duration-base)] ease-[var(--ease-standard)]"
      enter-from-class="opacity-0 -translate-y-1"
      leave-active-class="transition duration-[var(--duration-fast)] ease-[var(--ease-exit)]"
      leave-to-class="opacity-0"
    >
      <div v-if="mobileOpen" id="mobile-menu" class="border-t border-subtle-line bg-raised md:hidden">
        <nav :aria-label="t('nav.label')" class="page-container flex flex-col gap-1 py-3">
          <NuxtLink
            v-for="item in allNav"
            :key="item.to"
            :to="localePath(item.to)"
            :aria-current="isActive(item.to) ? 'page' : undefined"
            class="flex items-center gap-3 rounded-sm px-3 py-2.5 text-sm font-medium"
            :class="isActive(item.to) ? 'bg-accent-soft text-brand' : 'text-ink hover:bg-sunken'"
          >
            <LayoutAppIcon :name="item.icon" :size="18" />
            {{ t(item.labelKey) }}
          </NuxtLink>
          <NuxtLink
            :to="localePath('/app')"
            class="mt-2 flex items-center gap-3 rounded-sm border border-strong px-3 py-2.5 text-sm font-medium text-ink hover:bg-sunken"
          >
            <LayoutAppIcon name="user" :size="18" />
            {{ t('app.preview') }}
          </NuxtLink>
          <div class="mt-3 flex items-center justify-between gap-3 border-t border-subtle-line pt-3 sm:hidden">
            <span class="text-xs font-medium text-subtle">{{ t('common.language') }}</span>
            <UiAppLocaleSwitcher />
          </div>
        </nav>
      </div>
    </Transition>
  </header>
</template>
