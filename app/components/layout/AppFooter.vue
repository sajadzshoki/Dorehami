<script setup lang="ts">
import { footerNav } from '~/config/navigation'

const { t } = useI18n()
const localePath = useLocalePath()
const { name, tagline } = useBrand()
const year = new Date().getFullYear()
</script>

<template>
  <footer data-mobile-footer="hidden" class="mt-16 hidden border-t border-subtle-line bg-raised lg:block">
    <div class="page-container grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
      <div class="sm:col-span-2">
        <LayoutAppLogo />
        <p class="mt-3 max-w-[42ch] text-base font-semibold text-ink">{{ tagline }}</p>
        <p class="mt-2 max-w-[46ch] text-xs leading-relaxed text-subtle">{{ t('footer.note') }}</p>
        <p
          class="mt-4 inline-flex items-center gap-1.5 rounded-pill bg-brand-soft px-2.5 py-1 text-2xs font-bold text-brand-strong"
        >
          <span class="size-1.5 rounded-pill bg-brand" aria-hidden="true" />
          {{ t('common.persian') }} · {{ t('common.english') }}
        </p>
      </div>
      <nav v-for="group in footerNav" :key="group.titleKey" :aria-label="t(group.titleKey)">
        <h2 class="text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-subtle">
          {{ t(group.titleKey) }}
        </h2>
        <ul class="mt-3 flex flex-col gap-2">
          <li v-for="item in group.items" :key="item.to">
            <NuxtLink :to="localePath(item.to)" class="text-sm font-medium text-muted hover:text-ink">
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
