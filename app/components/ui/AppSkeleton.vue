<script setup lang="ts">
// Loading placeholder. It is `aria-hidden` on purpose: announcing a pile of empty
// boxes is noise. The surrounding region carries the live status instead.
withDefaults(
  defineProps<{
    width?: string
    height?: string
    rounded?: 'sm' | 'md' | 'lg' | 'pill'
    lines?: number
  }>(),
  { width: '100%', height: '1rem', rounded: 'sm', lines: 1 },
)

const radii = { sm: 'rounded-sm', md: 'rounded-md', lg: 'rounded-lg', pill: 'rounded-pill' }
</script>

<template>
  <div aria-hidden="true" class="flex flex-col gap-2">
    <div
      v-for="line in lines"
      :key="line"
      class="skeleton-shimmer"
      :class="radii[rounded]"
      :style="{ width: line === lines ? '70%' : width, height }"
    />
  </div>
</template>
