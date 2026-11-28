<script setup lang="ts">
definePageMeta({ layout: 'app' })

const { t } = useI18n()
const localePath = useLocalePath()

useSeoMeta({
  title: () => t('meta.app.title'),
  description: () => t('meta.app.description'),
  robots: 'noindex',
})
</script>

<template>
  <div>
    <header class="max-w-[55ch]">
      <h1 class="text-3xl font-semibold text-ink">{{ t('app.overviewTitle') }}</h1>
      <p class="mt-2 text-muted">{{ t('app.overviewLead') }}</p>
    </header>

    <div class="mt-8 grid gap-4 sm:grid-cols-2">
      <div class="rounded-lg border border-subtle-line bg-raised p-5">
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-base font-semibold text-ink">{{ t('app.overview') }}</h2>
          <UiAppBadge tone="accent">{{ t('app.preview') }}</UiAppBadge>
        </div>
        <div class="mt-4 flex flex-col gap-3">
          <UiAppSkeleton height="0.875rem" width="45%" />
          <UiAppSkeleton :lines="2" height="0.75rem" />
        </div>
        <p class="mt-4 text-sm text-muted">{{ t('app.emptyUpcoming') }}</p>
        <p class="mt-1 text-xs text-subtle">{{ t('app.emptyUpcomingBody') }}</p>
      </div>

      <UiAppEmptyState
        :title="t('app.emptyUpcoming')"
        :body="t('app.emptyUpcomingBody')"
        icon="calendar"
        class="justify-center"
      >
        <UiAppButton :to="localePath('/discover')">{{ t('app.exploreCta') }}</UiAppButton>
      </UiAppEmptyState>
    </div>
  </div>
</template>
