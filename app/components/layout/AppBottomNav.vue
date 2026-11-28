<script setup lang="ts">
// Mobile primary navigation — the app's floor. Four destinations, one thumb
// sweep, 44px+ targets. The active tab gets a soft pill behind its icon *and* a
// bolder label, so state is never conveyed by colour alone. It disappears as soon
// as the desktop header can show the same links.
import { primaryNav } from '~/config/navigation'

const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()

const items = computed(() => [...primaryNav, { labelKey: 'nav.yourEvents', to: '/app', icon: 'user' as const }])
const isActive = (to: string) => route.path === localePath(to) || route.path.startsWith(`${localePath(to)}/`)
</script>

<template>
  <nav
    :aria-label="t('nav.label')"
    class="fixed inset-x-0 bottom-0 z-40 border-t border-subtle-line bg-raised/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
  >
    <ul class="mx-auto grid max-w-lg grid-cols-4 px-1">
      <li v-for="item in items" :key="item.to">
        <NuxtLink
          :to="localePath(item.to)"
          :aria-current="isActive(item.to) ? 'page' : undefined"
          class="group relative flex h-[var(--layout-bottom-nav)] flex-col items-center justify-center gap-0.5 text-2xs"
          :class="isActive(item.to) ? 'font-bold text-brand-strong' : 'font-medium text-muted'"
        >
          <span
            class="grid h-8 w-14 place-items-center rounded-pill transition-all duration-200 ease-[var(--ease-spring)]"
            :class="isActive(item.to) ? 'bg-brand-soft' : 'group-active:scale-95'"
          >
            <UiAppIcon :name="item.icon" :size="22" :stroke="isActive(item.to) ? 2 : 1.75" />
          </span>
          {{ t(item.labelKey) }}
        </NuxtLink>
      </li>
    </ul>
  </nav>
</template>
