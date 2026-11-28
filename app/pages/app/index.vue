<script setup lang="ts">
// The signed-in overview (shell preview — no auth in this build, stated in the
// layout and repeated in the page copy). It shows the *shape* of a personal
// agenda: the next event large, the rest as rows, saved items as a rail.
import { demoEvents } from '~/data/events'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const { isRtl } = useDirection()
const ja = computed(() => locale.value === 'fa')

definePageMeta({ layout: 'app' })

useSeoMeta({
  title: () => t('meta.app.title'),
  description: () => t('meta.app.description'),
  robots: 'noindex',
})

const local = (text: { fa: string; en: string }) => (ja.value ? text.fa : text.en)

// A stable, curated set stands in for "my registrations" until accounts exist.
const agenda = computed(() =>
  demoEvents.filter((event) => ['rooftop-tea', 'tiny-concert', 'alborz-hike'].includes(event.id)),
)
const next = computed(() => agenda.value[0]!)
const rest = computed(() => agenda.value.slice(1))
const saved = computed(() =>
  demoEvents.filter((event) => ['book-club', 'pottery-workshop', 'photo-walk'].includes(event.id)),
)
</script>

<template>
  <div class="pb-4">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p class="text-sm font-semibold text-brand-strong">{{ t('app.greeting') }}</p>
        <h1 class="mt-0.5 text-3xl font-black leading-tight tracking-tight text-ink">{{ t('app.overviewTitle') }}</h1>
        <p class="mt-1.5 text-sm text-muted">{{ t('app.overviewLead') }}</p>
      </div>
      <UiAppButton
        :to="localePath('/discover')"
        variant="secondary"
        class="rounded-pill"
        :icon-end="isRtl ? 'arrow-left' : 'arrow-right'"
      >
        {{ t('app.exploreCta') }}
      </UiAppButton>
    </header>

    <!-- Next up: one wide, warm card. -->
    <section v-if="next" class="mt-6" aria-labelledby="next-heading">
      <h2 id="next-heading" class="mb-2 text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-subtle">
        {{ t('app.nextUp') }}
      </h2>
      <NuxtLink
        :to="localePath(`/events/${next.id}`)"
        class="group grid overflow-hidden rounded-2xl bg-raised ring-1 ring-subtle-line/70 transition-shadow hover:shadow-2 sm:grid-cols-[1.1fr_1fr]"
      >
        <UiAppImage
          :name="next.image.name"
          crop="wide"
          :alt="local(next.image.alt)"
          rounded="none"
          zoom
          sizes="(max-width: 640px) 100vw, 480px"
          class="min-h-[13rem]"
        />
        <div class="flex flex-col gap-2.5 p-5">
          <div class="flex items-center gap-2">
            <UiAppCategoryChip :category="next.category" />
            <span class="rounded-pill bg-success-soft px-2.5 py-1 text-2xs font-bold text-success">
              {{ t('event.joinedCta') }}
            </span>
          </div>
          <h3 class="text-xl font-extrabold leading-snug text-ink">{{ local(next.title) }}</h3>
          <p class="line-clamp-2 text-sm text-muted">{{ local(next.summary) }}</p>
          <div class="mt-auto flex items-center gap-3 pt-2">
            <UiAppDateBadge :date="next.startsAt" />
            <div class="text-xs text-muted">
              <p class="flex items-center gap-1.5">
                <UiAppIcon name="clock" :size="14" />
                {{ formatEventDate(next.startsAt, locale as 'fa' | 'en').time }}
              </p>
              <p class="mt-0.5 flex items-center gap-1.5">
                <UiAppIcon name="pin" :size="14" />
                {{ local(next.city) }}
              </p>
            </div>
          </div>
        </div>
      </NuxtLink>
    </section>

    <div class="mt-8 grid gap-8 lg:grid-cols-[1fr_19rem] lg:items-start">
      <!-- Upcoming rows -->
      <section aria-labelledby="upcoming-heading">
        <div class="mb-3 flex items-center justify-between gap-2">
          <h2 id="upcoming-heading" class="text-lg font-extrabold text-ink">{{ t('app.upcomingTitle') }}</h2>
          <span class="rounded-pill bg-sunken px-2.5 py-1 text-2xs font-bold text-muted">
            {{ t('app.upcomingCount', { count: formatNumber(agenda.length, locale as 'fa' | 'en') }) }}
          </span>
        </div>
        <div class="flex flex-col gap-2">
          <UiAppEventCard v-for="event in rest" :key="event.id" :event="event" variant="compact" />
        </div>
      </section>

      <!-- Saved rail -->
      <section aria-labelledby="saved-heading">
        <h2 id="saved-heading" class="mb-3 flex items-center gap-1.5 text-lg font-extrabold text-ink">
          <UiAppIcon name="bookmark" :size="18" class="text-subtle" />
          {{ t('app.savedTitle') }}
        </h2>
        <div v-if="saved.length" class="flex flex-col gap-2">
          <UiAppEventCard v-for="event in saved" :key="event.id" :event="event" variant="compact" />
        </div>
        <UiAppEmptyState v-else :title="t('app.savedEmpty')" :body="t('app.savedEmptyBody')" icon="bookmark">
          <UiAppButton :to="localePath('/discover')">{{ t('app.exploreCta') }}</UiAppButton>
        </UiAppEmptyState>
      </section>
    </div>
  </div>
</template>
