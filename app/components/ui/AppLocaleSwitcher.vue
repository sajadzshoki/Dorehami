<script setup lang="ts">
// Language control: one button per locale, each pointing at the equivalent URL.
// These are real links (not buttons with JS-only navigation), so they work with
// middle-click, copying, and crawlers, and each carries `hreflang`.
const { options } = useLocaleSwitch()

const visible = computed(() => options.value)
</script>

<template>
  <nav :aria-label="$t('common.language')" class="flex items-center gap-1 rounded-pill bg-sunken p-1">
    <NuxtLink
      v-for="option in visible"
      :key="option.code"
      :to="option.to"
      :hreflang="option.code"
      :lang="option.code"
      :aria-current="option.current ? 'true' : undefined"
      class="rounded-pill px-2.5 py-1.5 text-2xs font-bold transition-colors duration-[var(--duration-fast)]"
      :class="option.current ? 'bg-raised text-ink shadow-1' : 'text-muted hover:text-ink'"
    >
      {{ option.label }}
    </NuxtLink>
  </nav>
</template>
