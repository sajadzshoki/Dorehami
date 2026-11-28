<script setup lang="ts">
// The signed-in overview: the next confirmed gathering, the rest of the agenda,
// and the organizer shortcut. Everything comes from the real registrations API;
// there is no curated stand-in list.
import type { RegistrationView } from '~/types/events'
import { toEventCard } from '~/utils/event-view'
import { formatEventDate } from '~/utils/datetime'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const { isRtl } = useDirection()
const requestFetch = useRequestFetch()
const { authenticated, user, pending: sessionPending } = useSession()

definePageMeta({ layout: 'app' })

useSeoMeta({
  title: () => t('meta.app.title'),
  description: () => t('meta.app.description'),
  robots: 'noindex',
})

const { data } = await useAsyncData(
  'app-overview',
  async () => {
    if (!authenticated.value) return { items: [] as RegistrationView[] }
    const response = await requestFetch<{ data: { items: RegistrationView[] } }>('/api/v1/me/registrations')
    return response.data
  },
  { watch: [authenticated] },
)

const now = Date.now()
const upcoming = computed(() =>
  (data.value?.items ?? [])
    .filter((item) => item.status === 'confirmed' && new Date(item.occurrence.startsAt).getTime() > now)
    .sort((a, b) => new Date(a.occurrence.startsAt).getTime() - new Date(b.occurrence.startsAt).getTime()),
)
const cards = computed(() =>
  upcoming.value
    .map((item) => toEventCard(item.event, item.occurrence))
    .filter((card): card is NonNullable<typeof card> => Boolean(card)),
)
const nextCard = computed(() => cards.value[0])

function when(item: RegistrationView): string {
  const parts = formatEventDate(item.occurrence.startsAt, locale.value as 'fa' | 'en', item.event.timezone)
  return `${parts.weekday} ${parts.day} ${parts.month} · ${parts.time}`
}
</script>

<template>
  <div class="pb-4">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p class="text-sm font-semibold text-brand-strong">{{ t('app.greeting') }}</p>
        <h1 class="mt-0.5 text-3xl font-black leading-tight tracking-tight text-ink">
          {{ t('app.overviewTitle') }}
        </h1>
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

    <UiAppEmptyState
      v-if="!sessionPending && !authenticated"
      class="mt-8"
      icon="user"
      :title="t('app.signInTitle')"
      :body="t('app.signInBody')"
    >
      <UiAppButton :to="localePath('/login?redirect=/app')">{{ t('auth.verify') }}</UiAppButton>
    </UiAppEmptyState>

    <template v-else-if="authenticated">
      <UiAppEmptyState v-if="upcoming.length === 0" class="mt-8" icon="ticket" :title="t('app.noUpcoming')">
        <UiAppButton :to="localePath('/discover')">{{ t('app.exploreCta') }}</UiAppButton>
      </UiAppEmptyState>

      <template v-else>
        <section v-if="nextCard" class="mt-6" aria-labelledby="next-heading">
          <h2 id="next-heading" class="mb-2 text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-subtle">
            {{ t('app.nextUp') }}
          </h2>
          <NuxtLink
            :to="localePath(`/events/${nextCard.id}`)"
            class="group grid overflow-hidden rounded-2xl bg-raised ring-1 ring-subtle-line/70 transition-shadow hover:shadow-2 sm:grid-cols-[1.1fr_1fr]"
          >
            <UiAppImage
              :name="nextCard.image.name"
              crop="wide"
              :alt="nextCard.title[locale as 'fa' | 'en']"
              rounded="none"
              zoom
              sizes="(max-width: 640px) 100vw, 480px"
              class="min-h-[13rem]"
            />
            <div class="flex flex-col gap-2.5 p-5">
              <div class="flex items-center gap-2">
                <UiAppCategoryChip :category="nextCard.category" />
                <span class="rounded-pill bg-success-soft px-2.5 py-1 text-2xs font-bold text-success">
                  {{ t('event.joinedCta') }}
                </span>
              </div>
              <h3 class="text-xl font-extrabold leading-snug text-ink">
                {{ nextCard.title[locale as 'fa' | 'en'] }}
              </h3>
              <p class="line-clamp-2 text-sm text-muted">{{ nextCard.summary[locale as 'fa' | 'en'] }}</p>
              <div class="mt-auto flex items-center gap-3 pt-2">
                <UiAppDateBadge :date="nextCard.startsAt" :time-zone="nextCard.timeZone" />
                <div class="text-xs text-muted">
                  <p class="flex items-center gap-1.5">
                    <UiAppIcon name="clock" :size="14" />
                    {{ formatEventDate(nextCard.startsAt, locale as 'fa' | 'en', nextCard.timeZone).time }}
                  </p>
                  <p class="mt-0.5 flex items-center gap-1.5">
                    <UiAppIcon name="pin" :size="14" />
                    {{ nextCard.city[locale as 'fa' | 'en'] }}
                  </p>
                </div>
              </div>
            </div>
          </NuxtLink>
        </section>

        <section class="mt-8" aria-labelledby="upcoming-heading">
          <div class="mb-3 flex items-center justify-between gap-2">
            <h2 id="upcoming-heading" class="text-lg font-extrabold text-ink">{{ t('app.upcomingTitle') }}</h2>
            <span class="rounded-pill bg-sunken px-2.5 py-1 text-2xs font-bold text-muted">
              {{
                t('app.upcomingCount', {
                  count: formatNumber(upcoming.length, locale as 'fa' | 'en'),
                })
              }}
            </span>
          </div>
          <ul class="flex flex-col gap-2">
            <li
              v-for="item in upcoming"
              :key="item.id"
              class="flex flex-wrap items-center gap-3 rounded-lg bg-raised p-4 ring-1 ring-subtle-line/70"
            >
              <UiAppDateBadge :date="item.occurrence.startsAt" :time-zone="item.event.timezone" size="sm" />
              <div class="min-w-0 flex-1">
                <NuxtLink
                  :to="localePath(`/events/${item.event.slug}`)"
                  class="block truncate text-base font-bold text-ink hover:text-brand-strong"
                >
                  {{ item.event.title }}
                </NuxtLink>
                <p class="text-xs text-muted">{{ when(item) }} · {{ item.event.organizer.displayName }}</p>
              </div>
              <UiAppButton
                v-if="item.event.nextOccurrence?.joinUrl"
                variant="secondary"
                size="sm"
                icon="link"
                :to="item.event.nextOccurrence.joinUrl"
              >
                {{ t('event.joinLink') }}
              </UiAppButton>
            </li>
          </ul>
        </section>

        <section class="mt-8 rounded-xl bg-soft-brand p-5 ring-1 ring-brand/15">
          <h2 class="text-lg font-extrabold text-ink">{{ t('app.hostTitle') }}</h2>
          <p class="mt-1 max-w-[52ch] text-sm text-muted">{{ t('app.hostBody') }}</p>
          <UiAppButton class="mt-3" :to="localePath('/organizer')" icon="plus">
            {{ t('organizer.title') }}
          </UiAppButton>
        </section>

        <section
          v-if="user?.isPlatformAdmin"
          class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-subtle-line bg-raised p-5"
        >
          <div>
            <h2 class="text-lg font-extrabold text-ink">{{ t('admin.dashboard.title') }}</h2>
            <p class="mt-0.5 text-sm text-muted">{{ t('admin.dashboard.lead') }}</p>
          </div>
          <UiAppButton :to="localePath('/admin')" icon="settings">{{ t('admin.badge') }}</UiAppButton>
        </section>
      </template>
    </template>

    <p v-if="user" class="mt-6 text-2xs text-subtle">
      {{ user.displayName }}
    </p>
  </div>
</template>
