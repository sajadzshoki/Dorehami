<script setup lang="ts">
import { footerNav } from '~/config/navigation'

const { t } = useI18n()
const localePath = useLocalePath()
const { name, tagline } = useBrand()
const year = new Date().getFullYear()
</script>

<template>
  <footer class="mt-16 border-t border-subtle-line bg-raised">
    <div class="page-container grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
      <div class="sm:col-span-2">
        <LayoutAppLogo />
        <p class="mt-3 max-w-[42ch] text-sm text-muted">{{ tagline }}</p>
        <p class="mt-4 max-w-[46ch] text-xs text-subtle">{{ t('footer.note') }}</p>
      </div>
      <nav v-for="group in footerNav" :key="group.titleKey" :aria-label="t(group.titleKey)">
        <h2 class="text-xs font-semibold uppercase tracking-[var(--tracking-wide)] text-subtle">
          {{ t(group.titleKey) }}
        </h2>
        <ul class="mt-3 flex flex-col gap-2">
          <li v-for="item in group.items" :key="item.to">
            <NuxtLink :to="localePath(item.to)" class="text-sm text-muted hover:text-ink">
              {{ t(item.labelKey) }}
            </NuxtLink>
          </li>
        </ul>
      </nav>
    </div>
    <div class="border-t border-subtle-line">
      <div class="page-container flex flex-wrap items-center justify-between gap-2 py-4 text-xs text-subtle">
        <p>© {{ year }} {{ name }}</p>
        <p>{{ t('footer.rights') }}</p>
      </div>
    </div>
  </footer>
</template>
