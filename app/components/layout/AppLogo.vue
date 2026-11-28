<script setup lang="ts">
// The wordmark is configuration, not artwork committed per component: the name
// comes from `useBrand()`, so a rename needs no markup change (ADR-0019).
//
// The mark is two overlapping rings — two people, one table. It is drawn with
// currentColor so it inherits the brand token and keeps its meaning in both
// themes, and it is decorative: the accessible name comes from the link.
const props = withDefaults(defineProps<{ size?: 'sm' | 'md' }>(), { size: 'md' })

const { name } = useBrand()
const localePath = useLocalePath()

const sizes = { sm: 'text-base', md: 'text-xl' }
const markSizes = { sm: 'size-8', md: 'size-9' }
</script>

<template>
  <NuxtLink
    :to="localePath('/')"
    class="group inline-flex items-center gap-2 rounded-pill font-extrabold tracking-tight text-brand hover:opacity-95"
    :aria-label="name"
  >
    <span
      class="relative grid shrink-0 place-items-center rounded-[32%] bg-brand text-brand-on transition-transform duration-200 ease-[var(--ease-spring)] group-hover:-rotate-6"
      :class="markSizes[props.size]"
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" fill="none" class="size-5" stroke="currentColor" stroke-width="2.1">
        <circle cx="9.2" cy="10.4" r="4.1" />
        <circle cx="14.8" cy="13.6" r="4.1" />
      </svg>
      <span class="absolute end-1 top-1 size-1.5 rounded-pill bg-brand-on" />
    </span>
    <span :class="sizes[props.size]" class="text-ink" translate="no">{{ name }}</span>
  </NuxtLink>
</template>
