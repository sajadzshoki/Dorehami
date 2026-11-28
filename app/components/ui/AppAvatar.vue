<script setup lang="ts">
// Avatar with a deterministic fallback: initials from the name, never a broken
// image, and the whole control is announced once.
const props = withDefaults(
  defineProps<{
    name: string
    /** Optional by omission only: `withDefaults` cannot default to `undefined`
     *  under `exactOptionalPropertyTypes`, so the template guards with `v-if`. */
    src?: string | undefined
    size?: 'sm' | 'md' | 'lg'
  }>(),
  { size: 'md' },
)

const initials = computed(() =>
  props.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => [...part][0] ?? '')
    .join(''),
)

const sizes = { sm: 'size-8 text-xs', md: 'size-10 text-sm', lg: 'size-14 text-base' }
</script>

<template>
  <span
    class="inline-grid shrink-0 place-items-center overflow-hidden rounded-pill bg-brand-tint font-semibold text-brand"
    :class="sizes[props.size]"
    :title="props.name"
  >
    <img v-if="props.src" :src="props.src" :alt="props.name" class="size-full object-cover" />
    <template v-else>
      <span aria-hidden="true">{{ initials }}</span>
      <span class="sr-only">{{ props.name }}</span>
    </template>
  </span>
</template>
