<script setup lang="ts">
// Empty states are first-class: they explain why the area is empty and offer the
// next useful action instead of leaving a blank screen.
withDefaults(
  defineProps<{
    title: string
    body?: string | undefined
    icon?: import('~/components/ui/AppIcon.vue').IconName
  }>(),
  { icon: 'discover' },
)
</script>

<template>
  <div class="flex flex-col items-center gap-3 rounded-xl bg-raised px-6 py-14 text-center ring-1 ring-subtle-line">
    <span class="grid size-14 place-items-center rounded-pill bg-brand-soft text-brand-strong">
      <UiAppIcon :name="icon" :size="26" />
    </span>
    <h3 class="text-xl font-extrabold text-ink">{{ title }}</h3>
    <p v-if="body" class="max-w-[46ch] text-sm text-muted">{{ body }}</p>
    <div v-if="$slots.default" class="mt-2 flex flex-wrap items-center justify-center gap-2">
      <slot />
    </div>
  </div>
</template>
