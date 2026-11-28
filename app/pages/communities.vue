<script setup lang="ts">
const { t } = useI18n()
const localePath = useLocalePath()

useSeoMeta({
  title: () => t('meta.communities.title'),
  description: () => t('meta.communities.description'),
})
</script>

<template>
  <div class="page-container py-10">
    <header class="max-w-2xl">
      <h1 class="text-3xl font-semibold text-ink">{{ t('communities.title') }}</h1>
      <p class="mt-2 text-muted">{{ t('communities.lead') }}</p>
    </header>

    <UiAppEmptyState class="mt-8" icon="users" :title="t('communities.emptyTitle')" :body="t('communities.emptyBody')">
      <UiAppButton :to="localePath('/discover')">{{ t('communities.cta') }}</UiAppButton>
    </UiAppEmptyState>
  </div>
</template>
