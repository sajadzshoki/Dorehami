<script setup lang="ts">
// Shared loading boundary, used as `NuxtLayout` fallback and by pages that wait on
// data. It is one polite live region rather than a screenful of announcement.
const { t } = useI18n()
</script>

<template>
  <div class="page-container py-12" role="status" :aria-label="t('a11y.loadingRegion')" aria-live="polite">
    <UiAppSkeleton height="2rem" width="40%" />
    <div class="mt-6 grid gap-6 sm:grid-cols-3">
      <div v-for="index in 3" :key="index" class="rounded-lg border border-subtle-line bg-raised p-4">
        <UiAppSkeleton height="0.75rem" width="30%" />
        <div class="mt-3"><UiAppSkeleton :lines="3" height="0.75rem" /></div>
      </div>
    </div>
    <div class="mt-8 flex items-center justify-center gap-2 text-sm font-medium text-muted">
      <UiAppLoader :size="18" />
      {{ t('common.loading') }}
    </div>
  </div>
</template>
