<script setup lang="ts">
// Public header. Search is a real form that submits to the discovery route (so it
// works without JS and the URL is shareable). On phones the primary navigation is
// the shared floating island; the hamburger opens a side drawer rather than a
// top-down panel, so the header never changes the page's vertical rhythm.
import { primaryNav, secondaryNav } from '~/config/navigation'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()

const { authenticated } = useSession()
const { unreadCount } = useUnreadCount()
const { status: devStatus, load: loadDevStatus } = useDevStatus()

const mobileOpen = ref(false)
const menuButton = ref<HTMLButtonElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)
const drawerPanel = ref<HTMLElement | null>(null)
const query = ref('')

const allNav = computed(() => [...primaryNav, ...secondaryNav])
const isActive = (to: string) => route.path === localePath(to) || route.path.startsWith(`${localePath(to)}/`)

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

let previousBodyOverflow = ''
let restoreFocusOnClose = false

onMounted(() => {
  if (import.meta.dev) void loadDevStatus()
})

function openMenu() {
  restoreFocusOnClose = true
  mobileOpen.value = true
}

function closeMenu(restore = true) {
  restoreFocusOnClose = restore
  mobileOpen.value = false
}

watch(mobileOpen, async (open) => {
  if (!import.meta.client) return
  if (open) {
    previousBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    await nextTick()
    closeButton.value?.focus()
  } else {
    document.body.style.overflow = previousBodyOverflow
    if (restoreFocusOnClose) {
      await nextTick()
      menuButton.value?.focus()
    }
  }
})

onBeforeUnmount(() => {
  if (import.meta.client) document.body.style.overflow = previousBodyOverflow
})

function submitSearch() {
  const value = query.value.trim()
  navigateTo({ path: localePath('/discover'), query: value ? { q: value } : {} })
  closeMenu(false)
}

// Close on navigation. The destination page owns focus after it renders.
watch(
  () => route.fullPath,
  () => {
    if (mobileOpen.value) closeMenu(false)
  },
)

function onDrawerKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    closeMenu()
    return
  }
  if (event.key !== 'Tab') return

  const panel = drawerPanel.value
  if (!panel) return
  const focusable = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => element.offsetParent !== null || element === document.activeElement,
  )
  if (focusable.length === 0) return
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (!first || !last) return

  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}
</script>

<template>
  <header class="sticky top-0 z-40 border-b border-subtle-line/80 bg-canvas/85 backdrop-blur-md">
    <div class="page-container flex h-[var(--layout-header)] items-center gap-3 sm:gap-4">
      <LayoutAppLogo class="shrink-0" />
      <!-- Compact on phones: the full label plus the wordmark overflows a 320px
           header. The icon keeps the dev-only marker visible without stealing the
           space the menu button needs. -->
      <span
        v-if="devStatus.mockData"
        class="inline-flex shrink-0 items-center rounded-pill bg-warning-soft px-1.5 py-0.5 text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-warning min-[380px]:px-2"
        :title="t('auth.devDataTitle')"
      >
        <UiAppIcon name="info" :size="12" class="min-[380px]:hidden" />
        <span class="sr-only min-[380px]:not-sr-only">{{ t('auth.devDataBadge') }}</span>
      </span>

      <!-- Desktop search: a pill field that submits to /discover. -->
      <form class="ms-2 hidden max-w-sm flex-1 lg:block" role="search" @submit.prevent="submitSearch">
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
            :placeholder="t('common.search')"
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

      <!-- Desktop primary destinations. At 1024px the menu button opens the drawer for
           account, organizer and language controls; at 1280px those move into the
           header and the menu button disappears. -->
      <nav :aria-label="t('nav.label')" class="ms-auto hidden items-center gap-0.5 lg:flex">
        <NuxtLink
          v-for="item in primaryNav"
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

      <div class="flex items-center gap-1.5 max-lg:ms-auto">
        <div class="hidden xl:block"><UiAppLocaleSwitcher /></div>
        <div class="hidden xl:block"><UiAppThemeToggle /></div>
        <NuxtLink
          v-if="authenticated"
          :to="localePath('/notifications')"
          class="relative grid size-11 shrink-0 place-items-center rounded-pill text-ink transition-colors hover:bg-sunken"
          :aria-label="
            unreadCount > 0
              ? t('notifications.openWithUnread', { count: formatNumber(unreadCount, locale) })
              : t('notifications.open')
          "
        >
          <UiAppIcon name="bell" :size="20" />
          <span
            v-if="unreadCount > 0"
            class="absolute end-0.5 top-0.5 grid min-w-4 place-items-center rounded-pill bg-accent px-1 text-[0.6rem] font-bold leading-4 text-on-accent"
            aria-hidden="true"
          >
            {{ unreadCount > 9 ? (locale === 'fa' ? '۹+' : '9+') : formatNumber(unreadCount, locale) }}
          </span>
        </NuxtLink>

        <!-- Visibility lives on the wrapper: `AppButton` is `inline-flex`, and a
             `hidden` utility on the button itself would compete with that base
             display value. Shown on small tablets and from 1280px; phones and
             1024px use the drawer, where the account link always exists. -->
        <div class="hidden shrink-0 sm:block lg:hidden xl:block">
          <UiAppButton :to="localePath('/app')" variant="secondary" size="sm" icon="user" class="rounded-pill">
            {{ t('app.account') }}
          </UiAppButton>
        </div>

        <button
          ref="menuButton"
          type="button"
          class="grid size-11 shrink-0 place-items-center rounded-pill text-ink transition-colors hover:bg-sunken xl:hidden"
          :aria-expanded="mobileOpen"
          aria-controls="mobile-menu"
          aria-haspopup="dialog"
          :aria-label="mobileOpen ? t('nav.closeMenu') : t('nav.openMenu')"
          @click="mobileOpen ? closeMenu() : openMenu()"
        >
          <UiAppIcon :name="mobileOpen ? 'close' : 'menu'" :size="22" />
        </button>
      </div>
    </div>
  </header>

  <Teleport to="body">
    <Transition
      enter-active-class="transition-opacity duration-[var(--duration-base)] ease-[var(--ease-standard)]"
      enter-from-class="opacity-0"
      leave-active-class="transition-opacity duration-[var(--duration-fast)]"
      leave-to-class="opacity-0"
    >
      <div
        v-if="mobileOpen"
        class="fixed inset-0 z-50 bg-[var(--overlay)] backdrop-blur-[2px] xl:hidden"
        aria-hidden="true"
        @click="closeMenu()"
      />
    </Transition>

    <Transition
      enter-active-class="transition-transform duration-[var(--duration-base)] ease-[var(--ease-standard)]"
      enter-from-class="-translate-x-full rtl:translate-x-full"
      leave-active-class="transition-transform duration-[var(--duration-fast)] ease-[var(--ease-exit)]"
      leave-to-class="-translate-x-full rtl:translate-x-full"
    >
      <aside
        v-if="mobileOpen"
        id="mobile-menu"
        ref="drawerPanel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mobile-menu-title"
        class="fixed inset-y-0 start-0 z-50 flex w-[min(21rem,86vw)] max-w-sm flex-col overflow-y-auto border-e border-subtle-line bg-raised shadow-3 xl:hidden"
        @keydown="onDrawerKeydown"
      >
        <div
          class="flex items-center justify-between gap-3 border-b border-subtle-line px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))]"
        >
          <h2 id="mobile-menu-title" class="sr-only">{{ t('nav.menu') }}</h2>
          <LayoutAppLogo size="sm" />
          <button
            ref="closeButton"
            type="button"
            class="grid size-11 place-items-center rounded-pill text-ink transition-colors hover:bg-sunken"
            :aria-label="t('nav.closeMenu')"
            @click="closeMenu()"
          >
            <UiAppIcon name="close" :size="22" />
          </button>
        </div>

        <div class="flex flex-1 flex-col gap-1 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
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
                :placeholder="t('common.search')"
                class="h-12 w-full rounded-pill border border-subtle-line bg-canvas ps-11 pe-4 text-base text-ink placeholder:text-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)]"
              />
            </div>
          </form>

          <NuxtLink
            v-for="item in allNav"
            :key="item.to"
            :to="localePath(item.to)"
            :aria-current="isActive(item.to) ? 'page' : undefined"
            class="flex min-h-12 items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium"
            :class="isActive(item.to) ? 'bg-brand-soft text-brand-strong' : 'text-ink hover:bg-sunken'"
          >
            <UiAppIcon :name="item.icon" :size="20" />
            {{ t(item.labelKey) }}
          </NuxtLink>

          <NuxtLink
            :to="localePath('/app')"
            class="mt-2 flex min-h-12 items-center gap-3 rounded-pill border border-subtle-line px-4 py-3 text-sm font-medium text-ink hover:bg-sunken"
          >
            <UiAppIcon name="user" :size="20" />
            {{ t('app.account') }}
          </NuxtLink>

          <div class="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-subtle-line pt-3">
            <span class="text-xs font-medium text-subtle">{{ t('common.language') }}</span>
            <UiAppLocaleSwitcher />
            <UiAppThemeToggle />
          </div>
        </div>
      </aside>
    </Transition>
  </Teleport>
</template>
