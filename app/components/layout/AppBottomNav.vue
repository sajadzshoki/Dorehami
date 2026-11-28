<script setup lang="ts">
// Mobile primary navigation: a bottom tab bar with three real destinations, each
// meeting the 44px touch target. It is hidden once the desktop header shows the
// same links, so the two are never visible at once.
import { primaryNav } from '~/config/navigation'

const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()

const isActive = (to: string) => route.path === localePath(to) || route.path.startsWith(`${localePath(to)}/`)
</script>

<template>
  <nav
    :aria-label="t('nav.label')"
    class="fixed inset-x-0 bottom-0 z-40 border-t border-subtle-line bg-raised/96 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm md:hidden"
  >
    <ul class="grid grid-cols-3">
      <li v-for="item in primaryNav" :key="item.to">
        <NuxtLink
          :to="localePath(item.to)"
          :aria-current="isActive(item.to) ? 'page' : undefined"
          class="flex h-[var(--layout-bottom-nav)] flex-col items-center justify-center gap-1 text-2xs font-medium"
          :class="isActive(item.to) ? 'text-brand' : 'text-muted'"
        >
          <span
            class="grid h-7 w-12 place-items-center rounded-pill"
            :class="isActive(item.to) ? 'bg-accent-soft' : ''"
          >
            <LayoutAppIcon :name="item.icon" :size="20" />
          </span>
          {{ t(item.labelKey) }}
        </NuxtLink>
      </li>
    </ul>
  </nav>
</template>
