<script setup lang="ts">
// Public event detail, server-rendered.
//
// Everything a visitor needs to decide is in the first HTML: title, description,
// every upcoming session in the event's own timezone, capacity, organizer, and
// the registration state for *this* visitor (the session cookie is forwarded
// during SSR). The page is indexable only for real, published, upcoming events
// (SEO-AND-PERFORMANCE §2); drafts are a 404 and cancelled events stay reachable
// but are not offered as Event structured data.
import type { EventDetail, OccurrenceView } from '~/types/events'
import { categories } from '~/config/categories'
import { formatEventDate, relativeDayLabel, timeZoneLabel } from '~/utils/datetime'
import { eventFormatLabel, mediaForCategory, ogImageForCategory } from '~/utils/event-view'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const requestFetch = useRequestFetch()
const { isRtl } = useDirection()
const { show } = useAppToast()
const ja = computed(() => locale.value === 'fa')

const slug = computed(() => String(route.params.id ?? ''))
// Captured during setup: the head getter runs outside the request context.
const origin = useRequestURL().origin
const { data, error, refresh } = await useAsyncData(
  `event:${slug.value}`,
  () => requestFetch<{ data: EventDetail }>(`/api/v1/events/${slug.value}`),
  { watch: [slug] },
)

if (error.value || !data.value?.data) {
  throw createError({ statusCode: 404, statusMessage: 'Event not found', fatal: true })
}

const event = computed(() => data.value!.data)
const now = Date.now()
const upcoming = computed(() =>
  event.value.occurrences.filter(
    (occurrence) => new Date(occurrence.startsAt).getTime() > now && occurrence.status === 'scheduled',
  ),
)
const futureOccurrences = computed(() =>
  event.value.occurrences.filter((occurrence) => new Date(occurrence.startsAt).getTime() > now),
)
const nextOccurrence = computed<OccurrenceView | null>(() => upcoming.value[0] ?? null)
const image = computed(() => mediaForCategory(event.value.categories[0]))
const primaryCategory = computed(() => {
  const slug = event.value.categories[0]
  return categories.find((category) => category.id === slug)?.id ?? 'culture'
})
const isPast = computed(() => futureOccurrences.value.length === 0)
const canIndex = computed(() => event.value.status === 'published' && !isPast.value)

useSeoMeta({
  title: () => `${event.value.title} — ${t('meta.event.title')}`,
  description: () => event.value.summary,
  ogTitle: () => event.value.title,
  ogDescription: () => event.value.summary,
  ogType: 'article',
  ogImage: () => ogImageForCategory(event.value.categories[0]),
  twitterCard: 'summary_large_image',
  robots: () => (canIndex.value ? 'index, follow' : 'noindex, follow'),
})

useHead(() => ({
  link: [
    {
      rel: 'alternate',
      type: 'text/calendar',
      title: t('event.addToCalendar'),
      href: `/api/v1/events/${event.value.slug}/calendar.ics`,
    },
  ],
  script:
    canIndex.value && nextOccurrence.value
      ? [
          {
            type: 'application/ld+json',
            innerHTML: serializeJsonLd({
              '@context': 'https://schema.org',
              '@type': 'Event',
              name: event.value.title,
              description: event.value.summary,
              startDate: nextOccurrence.value.startsAt,
              endDate: nextOccurrence.value.endsAt,
              eventStatus: 'https://schema.org/EventScheduled',
              eventAttendanceMode:
                event.value.format === 'online'
                  ? 'https://schema.org/OnlineEventAttendanceMode'
                  : event.value.format === 'hybrid'
                    ? 'https://schema.org/MixedEventAttendanceMode'
                    : 'https://schema.org/OfflineEventAttendanceMode',
              inLanguage: event.value.contentLocale,
              url: `${origin}/events/${event.value.slug}`,
              organizer: { '@type': 'Organization', name: event.value.organizer.displayName },
              location: event.value.city
                ? {
                    '@type': 'Place',
                    name: event.value.venueText ?? event.value.city.nameFa,
                    address: {
                      '@type': 'PostalAddress',
                      addressLocality: event.value.city.nameFa,
                      addressCountry: 'IR',
                    },
                  }
                : { '@type': 'VirtualLocation', url: `${origin}/events/${event.value.slug}` },
              offers: {
                '@type': 'Offer',
                price: '0',
                priceCurrency: 'IRR',
                availability:
                  nextOccurrence.value.spotsLeft > 0 ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
              },
            }),
          },
        ]
      : [],
}))

const parts = computed(() =>
  nextOccurrence.value
    ? formatEventDate(nextOccurrence.value.startsAt, locale.value as 'fa' | 'en', event.value.timezone)
    : null,
)
const relative = computed(() =>
  nextOccurrence.value
    ? relativeDayLabel(nextOccurrence.value.startsAt, locale.value as 'fa' | 'en', t, new Date(), event.value.timezone)
    : '',
)
function occurrenceParts(occurrence: OccurrenceView) {
  return formatEventDate(occurrence.startsAt, locale.value as 'fa' | 'en', event.value.timezone)
}
function durationMinutes(occurrence: OccurrenceView): number {
  return Math.round((new Date(occurrence.endsAt).getTime() - new Date(occurrence.startsAt).getTime()) / 60_000)
}
function durationLabel(minutes: number): string {
  if (minutes < 60) return t('event.minutes', { count: formatNumber(minutes, locale.value as 'fa' | 'en') })
  const hours = Math.round((minutes / 60) * 10) / 10
  return t('event.hours', { count: formatNumber(hours, locale.value as 'fa' | 'en') })
}

const formatLabel = computed(() => eventFormatLabel(event.value.format, ja.value))
const zoneLabel = computed(() => timeZoneLabel(event.value.timezone, ja.value ? 'fa' : 'en'))
const cityName = computed(() =>
  event.value.city ? (ja.value ? event.value.city.nameFa : event.value.city.nameEn) : '',
)
const locationLine = computed(() => {
  if (event.value.format === 'online') return t('common.online')
  return [event.value.venueText, cityName.value].filter(Boolean).join(' · ')
})

const busyOccurrence = ref<string | null>(null)
const actionError = ref('')
const shareLabel = ref(t('event.shareCta'))

function errorMessage(failure: unknown): string {
  const code = (failure as { data?: { error?: { code?: string } } })?.data?.error?.code
  const map: Record<string, string> = {
    EVENT_FULL: t('event.errors.full'),
    ALREADY_REGISTERED: t('event.errors.registered'),
    REGISTRATION_CLOSED: t('event.errors.closed'),
    INVALID_STATE_TRANSITION: t('event.errors.closed'),
    RATE_LIMITED: t('event.errors.rateLimited'),
  }
  return (code && map[code]) || t('event.errors.generic')
}

async function register(occurrenceId: string) {
  if (!event.value.viewer.authenticated) {
    await navigateTo({ path: localePath('/login'), query: { redirect: route.fullPath } })
    return
  }
  actionError.value = ''
  busyOccurrence.value = occurrenceId
  try {
    await $fetch(`/api/v1/occurrences/${occurrenceId}/registrations`, { method: 'POST', body: {} })
    show(t('event.notice.registered'), { tone: 'success' })
    await refresh()
  } catch (failure) {
    actionError.value = errorMessage(failure)
  } finally {
    busyOccurrence.value = null
  }
}

async function cancel(registrationId: string, occurrenceId: string) {
  actionError.value = ''
  busyOccurrence.value = occurrenceId
  try {
    await $fetch(`/api/v1/me/registrations/${registrationId}`, { method: 'DELETE' })
    show(t('event.notice.cancelled'), { tone: 'info' })
    await refresh()
  } catch (failure) {
    actionError.value = errorMessage(failure)
  } finally {
    busyOccurrence.value = null
  }
}

async function share() {
  const url = window.location.href
  try {
    if (navigator.share) {
      await navigator.share({ title: event.value.title, url })
      return
    }
    await navigator.clipboard.writeText(url)
    shareLabel.value = t('ui.toast.copied')
    setTimeout(() => {
      shareLabel.value = t('event.shareCta')
    }, 2000)
  } catch {
    // The user dismissed the share sheet.
  }
}
</script>

<template>
  <div class="pb-8">
    <nav
      :aria-label="t('a11y.breadcrumb')"
      class="page-container flex items-center gap-1.5 pb-3 pt-5 text-xs text-subtle"
    >
      <NuxtLink :to="localePath('/discover')" class="hover:text-ink">{{ t('event.breadcrumbEvents') }}</NuxtLink>
      <UiAppIcon :name="isRtl ? 'chevron-left' : 'chevron-right'" :size="13" />
      <span class="truncate text-muted">{{ event.title }}</span>
    </nav>

    <section class="page-container">
      <div class="relative overflow-hidden rounded-2xl bg-ink sm:rounded-2xl">
        <UiAppImage
          :name="image.name"
          crop="wide"
          :alt="event.title"
          :position="image.position"
          rounded="none"
          scrim
          eager
          sizes="(max-width: 1240px) 100vw, 1240px"
          class="h-[19rem] sm:h-[24rem] lg:h-[27rem]"
        />

        <div class="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-4">
          <div class="flex flex-wrap items-center gap-2">
            <UiAppCategoryChip v-if="event.categories[0]" :category="primaryCategory" class="bg-raised/95 shadow-1" />
            <span
              v-if="event.format !== 'in_person'"
              class="inline-flex items-center gap-1 rounded-pill bg-raised/95 px-2.5 py-1 text-2xs font-bold text-cat-tech shadow-1"
            >
              <UiAppIcon name="globe" :size="13" />
              {{ formatLabel }}
            </span>
            <span
              v-if="event.status === 'cancelled'"
              class="rounded-pill bg-danger px-2.5 py-1 text-2xs font-bold text-brand-on shadow-1"
            >
              {{ t('event.cancelledEvent') }}
            </span>
          </div>
          <button
            type="button"
            class="grid size-10 place-items-center rounded-pill bg-raised/95 text-ink shadow-1 transition-transform active:scale-95"
            :aria-label="shareLabel"
            @click="share"
          >
            <UiAppIcon name="share" :size="18" />
          </button>
        </div>

        <div class="absolute inset-x-0 bottom-0 p-4 text-on-photo sm:p-7">
          <div class="flex items-end gap-4">
            <UiAppDateBadge
              v-if="nextOccurrence"
              :date="nextOccurrence.startsAt"
              :time-zone="event.timezone"
              tone="solid"
            />
            <div class="min-w-0">
              <p class="text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-on-photo/80">
                <template v-if="nextOccurrence">{{ relative }} · {{ parts?.time }}</template>
                <template v-else>{{ t('event.noUpcoming') }}</template>
              </p>
              <h1 class="mt-1 text-2xl font-black leading-tight sm:text-4xl">{{ event.title }}</h1>
              <p class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-on-photo/85">
                <span class="flex items-center gap-1.5">
                  <UiAppIcon name="pin" :size="14" />
                  {{ locationLine }}
                </span>
                <span v-if="nextOccurrence" class="flex items-center gap-1.5">
                  <UiAppIcon name="communities" :size="14" />
                  {{
                    t('event.spotsOf', {
                      registered: formatNumber(nextOccurrence.registeredCount, locale as 'fa' | 'en'),
                      capacity: formatNumber(nextOccurrence.capacity, locale as 'fa' | 'en'),
                    })
                  }}
                </span>
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <div class="page-container mt-8 grid gap-8 lg:grid-cols-[1fr_22rem] lg:items-start">
      <div>
        <section aria-labelledby="about-heading">
          <h2 id="about-heading" class="text-xl font-extrabold text-ink">{{ t('event.about') }}</h2>
          <p class="mt-2 max-w-[62ch] whitespace-pre-line text-base leading-relaxed text-muted">
            {{ event.description }}
          </p>
        </section>

        <section class="mt-7" aria-labelledby="facts-heading">
          <h2 id="facts-heading" class="text-xl font-extrabold text-ink">{{ t('event.whatToExpect') }}</h2>
          <dl class="mt-3 grid gap-3 sm:grid-cols-2">
            <div
              v-if="nextOccurrence && parts"
              class="flex items-start gap-3 rounded-lg bg-raised p-4 ring-1 ring-subtle-line/70"
            >
              <span
                class="grid size-9 shrink-0 place-items-center rounded-md bg-brand-soft text-brand-strong"
                aria-hidden="true"
              >
                <UiAppIcon name="calendar-day" :size="18" />
              </span>
              <div class="min-w-0">
                <dt class="text-2xs font-semibold uppercase tracking-wide text-subtle">{{ t('event.dateAndTime') }}</dt>
                <dd class="mt-0.5 text-sm font-bold text-ink">
                  {{ parts.weekday }} {{ parts.day }} {{ parts.month }} · {{ parts.time }}
                </dd>
                <dd class="text-2xs text-muted">
                  {{ durationLabel(durationMinutes(nextOccurrence)) }} · {{ zoneLabel }}
                </dd>
              </div>
            </div>
            <div class="flex items-start gap-3 rounded-lg bg-raised p-4 ring-1 ring-subtle-line/70">
              <span
                class="grid size-9 shrink-0 place-items-center rounded-md bg-cat-outdoors-soft text-cat-outdoors"
                aria-hidden="true"
              >
                <UiAppIcon name="pin" :size="18" />
              </span>
              <div class="min-w-0">
                <dt class="text-2xs font-semibold uppercase tracking-wide text-subtle">{{ t('event.location') }}</dt>
                <dd class="mt-0.5 text-sm font-bold text-ink">{{ locationLine || t('common.online') }}</dd>
              </div>
            </div>
            <div class="flex items-start gap-3 rounded-lg bg-raised p-4 ring-1 ring-subtle-line/70">
              <span
                class="grid size-9 shrink-0 place-items-center rounded-md bg-cat-learning-soft text-cat-learning"
                aria-hidden="true"
              >
                <UiAppIcon name="ticket" :size="18" />
              </span>
              <div class="min-w-0">
                <dt class="text-2xs font-semibold uppercase tracking-wide text-subtle">{{ t('event.price') }}</dt>
                <dd class="mt-0.5 text-sm font-bold text-ink">{{ t('common.free') }}</dd>
              </div>
            </div>
            <div class="flex items-start gap-3 rounded-lg bg-raised p-4 ring-1 ring-subtle-line/70">
              <span
                class="grid size-9 shrink-0 place-items-center rounded-md bg-cat-tech-soft text-cat-tech"
                aria-hidden="true"
              >
                <UiAppIcon name="globe" :size="18" />
              </span>
              <div class="min-w-0">
                <dt class="text-2xs font-semibold uppercase tracking-wide text-subtle">{{ t('event.formatLabel') }}</dt>
                <dd class="mt-0.5 text-sm font-bold text-ink">{{ formatLabel }}</dd>
                <dd v-if="event.format === 'hybrid'" class="text-2xs text-muted">{{ t('event.hybridNote') }}</dd>
              </div>
            </div>
          </dl>
        </section>

        <section class="mt-7" aria-labelledby="schedule-heading">
          <h2 id="schedule-heading" class="text-xl font-extrabold text-ink">{{ t('event.occurrencesHeading') }}</h2>
          <p class="mt-1 text-sm text-muted">{{ t('event.occurrencesHint', { timezone: zoneLabel }) }}</p>

          <UiAppAlert v-if="actionError" class="mt-4" tone="danger" :title="t('event.errors.title')">
            {{ actionError }}
          </UiAppAlert>

          <ul v-if="futureOccurrences.length" class="mt-3 flex flex-col gap-2">
            <li
              v-for="occurrence in futureOccurrences"
              :key="occurrence.id"
              class="flex flex-wrap items-center gap-3 rounded-lg bg-raised p-3 ring-1 ring-subtle-line/70"
            >
              <UiAppDateBadge
                :date="occurrence.startsAt"
                :time-zone="event.timezone"
                size="sm"
                :tone="occurrence.status === 'cancelled' ? 'paper' : 'soft'"
              />
              <div class="min-w-0 flex-1">
                <p class="text-sm font-bold text-ink">
                  <time :datetime="occurrence.startsAt">
                    {{ occurrenceParts(occurrence).weekday }} {{ occurrenceParts(occurrence).day }}
                    {{ occurrenceParts(occurrence).month }} · {{ occurrenceParts(occurrence).time }}
                  </time>
                </p>
                <p class="text-2xs text-muted">
                  <template v-if="occurrence.status === 'cancelled'">
                    {{ t('event.cancelledOccurrence') }}
                    <span v-if="occurrence.cancellationReason">— {{ occurrence.cancellationReason }}</span>
                  </template>
                  <template v-else>
                    {{
                      t('event.spotsOf', {
                        registered: formatNumber(occurrence.registeredCount, locale as 'fa' | 'en'),
                        capacity: formatNumber(occurrence.capacity, locale as 'fa' | 'en'),
                      })
                    }}
                    · {{ durationLabel(durationMinutes(occurrence)) }}
                  </template>
                </p>
                <a
                  v-if="occurrence.joinUrl && occurrence.status === 'scheduled'"
                  :href="occurrence.joinUrl"
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  class="mt-1 inline-flex items-center gap-1 text-2xs font-semibold text-link hover:underline"
                >
                  <UiAppIcon name="globe" :size="13" />
                  {{ t('event.joinLink') }}
                </a>
              </div>

              <div v-if="occurrence.status === 'scheduled'" class="flex items-center gap-1.5">
                <UiAppButton
                  v-if="occurrence.registeredByViewer && occurrence.registrationId"
                  variant="secondary"
                  size="sm"
                  icon="check"
                  :loading="busyOccurrence === occurrence.id"
                  @click="cancel(occurrence.registrationId, occurrence.id)"
                >
                  {{ t('event.cancelRegistration') }}
                </UiAppButton>
                <UiAppButton v-else-if="occurrence.spotsLeft <= 0" variant="secondary" size="sm" disabled icon="ticket">
                  {{ t('event.fullCta') }}
                </UiAppButton>
                <UiAppButton
                  v-else-if="event.viewer.authenticated"
                  size="sm"
                  icon="ticket"
                  :loading="busyOccurrence === occurrence.id"
                  :disabled="event.status !== 'published'"
                  @click="register(occurrence.id)"
                >
                  {{ t('event.registerCta') }}
                </UiAppButton>
                <UiAppButton
                  v-else
                  size="sm"
                  icon="user"
                  @click="navigateTo({ path: localePath('/login'), query: { redirect: route.fullPath } })"
                >
                  {{ t('event.signInCta') }}
                </UiAppButton>
              </div>
            </li>
          </ul>
          <UiAppEmptyState
            v-else
            icon="calendar"
            :title="t('event.noUpcomingTitle')"
            :body="t('event.noUpcomingBody')"
          />
        </section>

        <p class="mt-5 flex items-start gap-2 rounded-md bg-sunken px-3 py-2.5 text-xs text-muted">
          <UiAppIcon name="info" :size="15" class="mt-0.5 shrink-0" />
          {{ t('event.registrationNote') }}
        </p>
      </div>

      <aside class="lg:sticky lg:top-[calc(var(--layout-header)+1rem)]">
        <div class="rounded-xl bg-raised p-4 shadow-2 ring-1 ring-subtle-line/70">
          <div class="flex items-baseline justify-between gap-2">
            <p class="text-xl font-black text-ink">{{ t('common.free') }}</p>
            <p
              v-if="nextOccurrence"
              class="text-xs font-semibold"
              :class="nextOccurrence.spotsLeft <= 3 ? 'text-warning' : 'text-success'"
            >
              {{
                nextOccurrence.spotsLeft <= 0
                  ? t('event.capacityFull')
                  : t('event.spotsLeft', { count: formatNumber(nextOccurrence.spotsLeft, locale as 'fa' | 'en') })
              }}
            </p>
          </div>

          <div v-if="nextOccurrence" class="mt-3">
            <div class="h-1.5 w-full overflow-hidden rounded-pill bg-sunken" aria-hidden="true">
              <div
                class="h-full rounded-pill bg-brand-strong transition-[width] duration-500"
                :style="{
                  width: `${Math.min((nextOccurrence.registeredCount / nextOccurrence.capacity) * 100, 100)}%`,
                }"
              />
            </div>
            <p class="mt-1.5 text-2xs text-muted">
              {{
                t('event.spotsOf', {
                  registered: formatNumber(nextOccurrence.registeredCount, locale as 'fa' | 'en'),
                  capacity: formatNumber(nextOccurrence.capacity, locale as 'fa' | 'en'),
                })
              }}
            </p>
          </div>

          <template v-if="nextOccurrence">
            <UiAppButton
              v-if="nextOccurrence.registeredByViewer && nextOccurrence.registrationId"
              class="mt-4"
              block
              variant="secondary"
              icon="check"
              :loading="busyOccurrence === nextOccurrence.id"
              @click="cancel(nextOccurrence.registrationId, nextOccurrence.id)"
            >
              {{ t('event.cancelRegistration') }}
            </UiAppButton>
            <UiAppButton
              v-else-if="event.viewer.authenticated"
              class="mt-4"
              block
              icon="ticket"
              :disabled="nextOccurrence.spotsLeft <= 0 || event.status !== 'published'"
              :loading="busyOccurrence === nextOccurrence.id"
              @click="register(nextOccurrence.id)"
            >
              {{ nextOccurrence.spotsLeft <= 0 ? t('event.fullCta') : t('event.joinCta') }}
            </UiAppButton>
            <UiAppButton
              v-else
              class="mt-4"
              block
              icon="user"
              @click="navigateTo({ path: localePath('/login'), query: { redirect: route.fullPath } })"
            >
              {{ t('event.signInCta') }}
            </UiAppButton>
          </template>

          <UiAppButton
            class="mt-2"
            block
            variant="secondary"
            size="sm"
            icon="calendar-plus"
            :href="`/api/v1/events/${event.slug}/calendar.ics`"
          >
            {{ t('event.addToCalendar') }}
          </UiAppButton>
          <p class="mt-1.5 text-2xs leading-relaxed text-subtle">
            {{ t('event.calendarReminderNote') }}
          </p>

          <dl class="mt-4 flex flex-col gap-3 border-t border-subtle-line pt-4">
            <div v-if="parts" class="flex items-start gap-2.5">
              <UiAppIcon name="calendar-day" :size="16" class="mt-0.5 shrink-0 text-subtle" />
              <div>
                <dt class="text-2xs font-semibold text-subtle">{{ t('event.dateAndTime') }}</dt>
                <dd class="text-sm font-semibold text-ink">{{ parts.weekday }} {{ parts.day }} {{ parts.month }}</dd>
                <dd class="text-2xs text-muted">{{ parts.time }} · {{ zoneLabel }}</dd>
              </div>
            </div>
            <div class="flex items-start gap-2.5">
              <UiAppIcon name="pin" :size="16" class="mt-0.5 shrink-0 text-subtle" />
              <div>
                <dt class="text-2xs font-semibold text-subtle">{{ t('event.location') }}</dt>
                <dd class="text-sm font-semibold text-ink">{{ locationLine || t('common.online') }}</dd>
              </div>
            </div>
            <div class="flex items-start gap-2.5">
              <UiAppIcon name="communities" :size="16" class="mt-0.5 shrink-0 text-subtle" />
              <div>
                <dt class="text-2xs font-semibold text-subtle">{{ t('event.organizerLabel') }}</dt>
                <dd class="text-sm font-semibold text-ink">{{ event.organizer.displayName }}</dd>
              </div>
            </div>
          </dl>
        </div>
      </aside>
    </div>
  </div>
</template>
