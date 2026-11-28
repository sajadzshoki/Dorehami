<script setup lang="ts">
// The wordmark is configuration, not artwork committed per component: the name
// comes from `useBrand()`, so a rename needs no markup change (ADR-0019).
//
// The mark is the supplied logo (`public/brand/`, see `scripts/brand-mark.mjs`),
// rendered by `UiAppMark` so the header, the footer and the browser icon cannot
// drift apart. It is decorative here: the accessible name comes from the link.
const props = withDefaults(defineProps<{ size?: 'sm' | 'md' }>(), { size: 'md' })

const { name } = useBrand()
const localePath = useLocalePath()

const sizes = { sm: 'text-base', md: 'text-xl' }
</script>

<template>
  <NuxtLink
    :to="localePath('/')"
    class="group inline-flex items-center gap-2 rounded-pill font-extrabold tracking-tight text-brand hover:opacity-95"
    :aria-label="name"
  >
    <UiAppMark
      :size="props.size === 'sm' ? 30 : 34"
      shape="none"
      class="transition-transform duration-200 ease-[var(--ease-spring)] group-hover:-rotate-6 motion-reduce:transform-none"
    />
    <span :class="sizes[props.size]" class="text-ink" translate="no">{{ name }}</span>
  </NuxtLink>
</template>
