<script setup lang="ts">
// Public header. Search is a real form that submits to the discovery route (so it
// works without JS and the URL is shareable), navigation is a pill "island", and
// the mobile bar carries only what a thumb needs: brand, search, menu.
import { primaryNav, secondaryNav } from '~/config/navigation'

const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()

const { authenticated } = useSession()
const { unreadCount } = useUnreadCount()

const mobileOpen = ref(false)
const menuButton = ref<HTMLButtonElement | null>(null)
const query = ref('')

const allNav = computed(() => [...primaryNav, ...secondaryNav])
const isActive = (to: string) => route.path === localePath(to) || route.path.startsWith(`${localePath(to)}/`)

function submitSearch() {
  const value = query.value.trim()
  navigateTo({ path: localePath('/discover'), query: value ? { q: value } : {} })
  mobileOpen.value = false
}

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
  <header class="sticky top-0 z-40 border-b border-subtle-line/80 bg-canvas/85 backdrop-blur-md">
    <div class="page-container flex h-[var(--layout-header)] items-center gap-4">
      <LayoutAppLogo />

      <!-- Desktop search: a pill field that submits to /discover. -->
      <form class="ms-2 hidden max-w-md flex-1 lg:block" role="search" @submit.prevent="submitSearch">
        <label for="header-search" class="sr-only">{{ t('common.search') }}</label>
        <div class="group relative">
          <UiAppIcon
            name="search"
            :size="18"
            class="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-subtle transition-colors group-focus-within:text-ink"
          />
          <input
            id="header-search"
            v-model="query"
            type="search"
            :placeholder="t('discover.searchPlaceholder')"
            class="h-11 w-full rounded-pill border border-subtle-line bg-raised ps-11 pe-24 text-sm text-ink placeholder:text-subtle focus:border-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)]"
          />
          <button
            type="submit"
            class="absolute end-1.5 top-1/2 flex h-8 -translate-y-1/2 items-center gap-1.5 rounded-pill bg-accent px-3.5 text-xs font-semibold text-on-accent transition-colors hover:bg-accent-hover"
          >
            {{ t('home.searchButton') }}
          </button>
        </div>
      </form>

      <nav :aria-label="t('nav.label')" class="ms-auto hidden items-center gap-0.5 md:flex">
        <NuxtLink
          v-for="item in allNav"
          :key="item.to"
          :to="localePath(item.to)"
          :aria-current="isActive(item.to) ? 'page' : undefined"
          class="relative rounded-pill px-3.5 py-2 text-sm font-medium transition-colors duration-[var(--duration-fast)]"
          :class="isActive(item.to) ? 'text-ink' : 'text-muted hover:text-ink'"
        >
          {{ t(item.labelKey) }}
          <span
            v-if="isActive(item.to)"
            class="absolute inset-x-3.5 -bottom-0.5 h-[2px] rounded-pill bg-brand"
            aria-hidden="true"
          />
        </NuxtLink>
      </nav>

      <!-- On a phone the bottom island owns primary navigation, so the header keeps
           only brand and search (plus the account link, which the island does not
           carry). Theme and language live in the island-adjacent disclosure panel
           and on desktop. -->
      <div class="flex items-center gap-1.5 max-md:ms-auto">
        <!-- Wrappers, not classes on the components: a `hidden` passed alongside the
             component's own `flex`/`grid` is a same-specificity conflict whose winner
             depends on stylesheet order. -->
        <div class="hidden md:block"><UiAppLocaleSwitcher /></div>
        <div class="hidden md:block"><UiAppThemeToggle /></div>
        <NuxtLink
          v-if="authenticated"
          :to="localePath('/notifications')"
          class="relative grid size-11 place-items-center rounded-pill text-ink transition-colors hover:bg-sunken"
          :aria-label="
            unreadCount > 0 ? t('notifications.openWithUnread', { count: unreadCount }) : t('notifications.open')
          "
        >
          <UiAppIcon name="bell" :size="20" />
          <span
            v-if="unreadCount > 0"
            class="absolute end-0.5 top-0.5 grid min-w-4 place-items-center rounded-pill bg-accent px-1 text-[0.6rem] font-bold leading-4 text-on-accent"
            aria-hidden="true"
          >
            {{ unreadCount > 9 ? '9+' : unreadCount }}
          </span>
        </NuxtLink>

        <UiAppButton
          :to="localePath('/app')"
          variant="secondary"
          size="sm"
          icon="user"
          class="hidden rounded-pill sm:inline-flex"
        >
          {{ t('app.account') }}
        </UiAppButton>

        <button
          ref="menuButton"
          type="button"
          class="grid size-11 place-items-center rounded-pill text-ink transition-colors hover:bg-sunken md:hidden"
          :aria-expanded="mobileOpen"
          aria-controls="mobile-menu"
          :aria-label="mobileOpen ? t('nav.closeMenu') : t('nav.openMenu')"
          @click="mobileOpen = !mobileOpen"
          @keydown="onEscape"
        >
          <UiAppIcon :name="mobileOpen ? 'close' : 'menu'" :size="22" />
        </button>
      </div>
    </div>

    <!-- Mobile disclosure: in-flow, so no focus is lost when it opens. -->
    <Transition
      enter-active-class="transition duration-[var(--duration-base)] ease-[var(--ease-standard)]"
      enter-from-class="opacity-0 -translate-y-2"
      leave-active-class="transition duration-[var(--duration-fast)] ease-[var(--ease-exit)]"
      leave-to-class="opacity-0"
    >
      <div v-if="mobileOpen" id="mobile-menu" class="border-t border-subtle-line bg-raised md:hidden">
        <div class="page-container flex flex-col gap-1 py-4">
          <form role="search" class="mb-2" @submit.prevent="submitSearch">
            <label for="mobile-search" class="sr-only">{{ t('common.search') }}</label>
            <div class="relative">
              <UiAppIcon
                name="search"
                :size="18"
                class="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-subtle"
              />
              <input
                id="mobile-search"
                v-model="query"
                type="search"
                :placeholder="t('discover.searchPlaceholder')"
                class="h-12 w-full rounded-pill border border-subtle-line bg-canvas ps-11 pe-4 text-sm text-ink placeholder:text-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)]"
              />
            </div>
          </form>

          <NuxtLink
            v-for="item in allNav"
            :key="item.to"
            :to="localePath(item.to)"
            :aria-current="isActive(item.to) ? 'page' : undefined"
            class="flex items-center gap-3 rounded-md px-3 py-3 text-sm font-medium"
            :class="isActive(item.to) ? 'bg-brand-soft text-brand-strong' : 'text-ink hover:bg-sunken'"
          >
            <UiAppIcon :name="item.icon" :size="20" />
            {{ t(item.labelKey) }}
          </NuxtLink>

          <NuxtLink
            :to="localePath('/app')"
            class="mt-2 flex items-center gap-3 rounded-pill border border-subtle-line px-4 py-3 text-sm font-medium text-ink hover:bg-sunken"
          >
            <UiAppIcon name="user" :size="20" />
            {{ t('app.account') }}
          </NuxtLink>

          <!-- On a phone the island owns navigation, so the disclosure carries the
               two controls the island does not: appearance and language. -->
          <div
            class="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-subtle-line pt-3 md:hidden"
          >
            <span class="text-xs font-medium text-subtle">{{ t('common.language') }}</span>
            <UiAppLocaleSwitcher />
            <UiAppThemeToggle />
          </div>
        </div>
      </div>
    </Transition>
  </header>
</template>
