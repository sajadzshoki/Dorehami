<script setup lang="ts">
// Reusable error surface for route-level errors and failed sections. It states
// what happened, keeps the technical status available, and offers a real way out.
defineProps<{ title?: string | undefined; body?: string | undefined; status?: string | undefined }>()

const { t } = useI18n()
const localePath = useLocalePath()
const emit = defineEmits<{ retry: [] }>()
</script>

<template>
  <div class="flex flex-col items-center gap-3 rounded-lg border border-subtle-line bg-raised px-6 py-12 text-center">
    <span class="grid size-12 place-items-center rounded-pill bg-danger-soft text-danger">
      <UiAppIcon name="alert" :size="22" />
    </span>
    <h2 class="text-xl font-semibold text-ink">{{ title ?? t('ui.error.title') }}</h2>
    <p class="max-w-[48ch] text-sm text-muted">{{ body ?? t('ui.error.body') }}</p>
    <p v-if="status" class="font-mono text-xs text-subtle">{{ status }}</p>
    <div class="mt-2 flex flex-wrap items-center justify-center gap-2">
      <UiAppButton variant="primary" @click="emit('retry')">{{ t('ui.error.retry') }}</UiAppButton>
      <UiAppButton variant="secondary" :to="localePath('/')">{{ t('ui.error.home') }}</UiAppButton>
    </div>
  </div>
</template>
