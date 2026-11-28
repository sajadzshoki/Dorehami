<script setup lang="ts">
// Public organizer page: indexable, real events only, suspended organizers hidden.
import type { EventSummary } from '~/types/events'
import { toEventCard } from '~/utils/event-view'

const { t } = useI18n()
const route = useRoute()
const requestFetch = useRequestFetch()

const slug = computed(() => String(route.params.slug ?? ''))
const { data, error } = await useAsyncData(
  `organizer-page:${slug.value}`,
  () =>
    requestFetch<{
      data: { organizer: { slug: string; displayName: string; bio: string | null }; events: EventSummary[] }
    }>(`/api/v1/organizers/${slug.value}`),
  { watch: [slug] },
)

if (error.value || !data.value?.data) {
  throw createError({ statusCode: 404, statusMessage: 'Organizer not found', fatal: true })
}

const organizer = computed(() => data.value!.data.organizer)
const events = computed(() =>
  data
    .value!.data.events.map((event) => toEventCard(event))
    .filter((event): event is NonNullable<typeof event> => Boolean(event)),
)

useSeoMeta({
  title: () => `${organizer.value.displayName} — ${t('nav.organizer')}`,
  description: () => organizer.value.bio ?? t('meta.organizer.description'),
  ogTitle: () => organizer.value.displayName,
  ogDescription: () => organizer.value.bio ?? t('meta.organizer.description'),
  robots: () => (organizer.value ? 'index, follow' : 'noindex, follow'),
})
</script>

<template>
  <div class="page-container py-8">
    <header class="flex items-center gap-4">
      <UiAppAvatar :name="organizer.displayName" size="lg" />
      <div>
        <p class="text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-brand-strong">
          {{ t('event.organizerLabel') }}
        </p>
        <h1 class="text-2xl font-black text-ink">{{ organizer.displayName }}</h1>
        <p v-if="organizer.bio" class="mt-1 max-w-2xl text-sm text-muted">{{ organizer.bio }}</p>
      </div>
    </header>

    <section class="mt-8">
      <h2 class="text-xl font-extrabold text-ink">{{ t('home.rails.soonTitle') }}</h2>
      <div v-if="events.length" class="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <UiAppEventCard v-for="(event, index) in events" :key="event.id" :event="event" :eager="index === 0" />
      </div>
      <UiAppEmptyState v-else class="mt-4" icon="calendar" :title="t('event.noUpcomingTitle')" />
    </section>
  </div>
</template>
