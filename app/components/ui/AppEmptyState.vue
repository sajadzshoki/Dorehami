<script setup lang="ts">
// Empty states are first-class: they explain why the area is empty and offer the
// next useful action instead of leaving a blank screen.
withDefaults(
  defineProps<{
    title: string
    body?: string | undefined
    icon?: 'compass' | 'calendar' | 'users' | 'sparkles'
  }>(),
  { icon: 'compass' },
)
</script>

<template>
  <div class="flex flex-col items-center gap-3 rounded-lg border border-subtle-line bg-raised px-6 py-12 text-center">
    <span class="grid size-12 place-items-center rounded-pill bg-accent-soft text-link">
      <UiAppIcon :name="icon" :size="22" />
    </span>
    <h3 class="text-lg font-semibold text-ink">{{ title }}</h3>
    <p v-if="body" class="max-w-[46ch] text-sm text-muted">{{ body }}</p>
    <div v-if="$slots.default" class="mt-2 flex flex-wrap items-center justify-center gap-2">
      <slot />
    </div>
  </div>
</template>
