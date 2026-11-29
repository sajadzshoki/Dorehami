<script setup lang="ts">
// Administration shell. Authorization is enforced by every /api/v1/admin route;
// this layout only decides what an authenticated platform admin sees. Non-admins
// never reach it because each admin page turns the API's 403 into a 404.
const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const { user } = useSession()
const { isRtl } = useDirection()

const sections = computed(() => [
  { to: '/admin', label: t('admin.nav.dashboard'), icon: 'grid' as const },
  { to: '/admin/users', label: t('admin.nav.users'), icon: 'user' as const },
  { to: '/admin/organizers', label: t('admin.nav.organizers'), icon: 'communities' as const },
  { to: '/admin/events', label: t('admin.nav.events'), icon: 'calendar' as const },
  { to: '/admin/communities', label: t('admin.nav.communities'), icon: 'community' as const },
  { to: '/admin/reports', label: t('admin.nav.reports'), icon: 'alert' as const },
  { to: '/admin/audit', label: t('admin.nav.audit'), icon: 'list' as const },
  { to: '/admin/settings', label: t('admin.nav.settings'), icon: 'settings' as const },
])

const isActive = (to: string) =>
  to === '/admin' ? route.path === localePath(to) : route.path.startsWith(localePath(to))
</script>

<template>
  <div class="min-h-dvh bg-canvas">
    <header class="border-b border-subtle-line bg-raised">
      <div class="page-container flex min-h-16 flex-wrap items-center gap-3 py-3">
        <LayoutAppLogo />
        <span class="rounded-pill bg-soft-brand px-2.5 py-1 text-2xs font-bold text-brand-strong">
          {{ t('admin.badge') }}
        </span>
        <span v-if="user" class="ms-auto hidden text-sm text-muted sm:block">{{ user.displayName }}</span>
        <UiAppButton
          :to="localePath('/app')"
          variant="secondary"
          size="sm"
          :icon="isRtl ? 'arrow-right' : 'arrow-left'"
        >
          {{ t('admin.backToApp') }}
        </UiAppButton>
      </div>
    </header>

    <div class="page-container grid gap-6 py-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <nav :aria-label="t('admin.nav.label')" class="lg:sticky lg:top-6 lg:self-start">
        <ul class="flex gap-1 overflow-x-auto pb-1 lg:flex-col">
          <li v-for="item in sections" :key="item.to" class="shrink-0 lg:shrink">
            <NuxtLink
              :to="localePath(item.to)"
              :aria-current="isActive(item.to) ? 'page' : undefined"
              class="flex items-center gap-2 rounded-pill px-3 py-2 text-sm font-semibold transition-colors"
              :class="isActive(item.to) ? 'bg-brand text-brand-on' : 'text-muted hover:bg-sunken hover:text-ink'"
            >
              <UiAppIcon :name="item.icon" :size="17" />
              {{ item.label }}
            </NuxtLink>
          </li>
        </ul>
      </nav>

      <main id="main" class="min-w-0">
        <slot />
      </main>
    </div>
  </div>
</template>
