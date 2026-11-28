<script setup lang="ts">
// The wordmark is configuration, not artwork committed per component: the name
// comes from `useBrand()`, so a rename needs no markup change (ADR-0019).
const props = withDefaults(defineProps<{ size?: 'sm' | 'md' }>(), { size: 'md' })
const { name, brand } = useBrand()
const localePath = useLocalePath()

const sizes = { sm: 'text-base', md: 'text-lg' }
const markSizes = { sm: 'size-7 text-[0.7rem]', md: 'size-8 text-xs' }
</script>

<template>
  <NuxtLink
    :to="localePath('/')"
    class="inline-flex items-center gap-2.5 rounded-sm font-semibold text-brand hover:opacity-90"
    :aria-label="name"
  >
    <span
      class="grid place-items-center rounded-md bg-brand font-semibold text-canvas"
      :class="markSizes[props.size]"
      aria-hidden="true"
      translate="no"
    >
      {{ brand.mark }}
    </span>
    <span :class="sizes[props.size]" class="tracking-tight">{{ name }}</span>
  </NuxtLink>
</template>
