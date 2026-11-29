<script setup lang="ts">
// Manage one event: content, publication, sessions, recurrence.
//
// Each mutation sends the server the values it needs to enforce an invariant —
// the occurrence `revision` for optimistic concurrency, and a reason for a
// cancellation so registrants are told why. The page never edits a registration.
import type { OrganizerEvent } from '~/types/events'
import type { OrganizerRegistrationOverview } from '~/types/admin'
import type { CommunitySummary } from '~/types/communities'
import { isValidIanaZone, wallClockToIso } from '~/utils/timezone'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const requestFetch = useRequestFetch()
const { authenticated, pending: sessionPending } = useSession()
const { show } = useAppToast()
const ja = computed(() => locale.value === 'fa')

useSeoMeta({ title: () => t('organizer.manage'), robots: 'noindex, nofollow' })

const eventId = computed(() => String(route.params.id ?? ''))
const { data, error, refresh } = await useAsyncData(
  `organizer-event:${eventId.value}`,
  async () => {
    if (!authenticated.value) return null
    return requestFetch<{ data: OrganizerEvent }>(`/api/v1/me/organizer/events/${eventId.value}`)
  },
  { watch: [eventId, authenticated] },
)

const event = computed(() => data.value?.data ?? null)
const occurrences = computed(() => event.value?.occurrences ?? [])

const { data: registrationsData } = await useAsyncData(
  `organizer-registrations:${eventId.value}`,
  async () => {
    if (!authenticated.value) return null
    try {
      const response = await requestFetch<{ data: OrganizerRegistrationOverview }>(
        `/api/v1/me/organizer/events/${eventId.value}/registrations`,
      )
      return response.data
    } catch {
      return null
    }
  },
  { watch: [eventId, authenticated] },
)
const overview = computed(() => registrationsData.value ?? null)
const eventTimezone = computed(() => event.value?.timezone ?? 'Asia/Tehran')
const eventCancelled = computed(() => event.value?.status === 'cancelled')
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Event not found', fatal: true })

const communities = await useAsyncData('organizer-communities', () =>
  requestFetch<{ data: { items: CommunitySummary[] } }>('/api/v1/communities', { query: { pageSize: 48 } }),
)
const linkedCommunityId = ref('')
watchEffect(() => {
  linkedCommunityId.value = event.value?.community?.id ?? ''
})
const communityOptions = computed(() => [
  { value: '', label: t('community.noCommunity') },
  ...(communities.data.value?.data.items ?? []).map((community) => ({ value: community.id, label: community.name })),
])
async function saveCommunityLink() {
  busy.value = 'community'
  errorMessage.value = ''
  try {
    await $fetch(`/api/v1/me/organizer/events/${eventId.value}/community`, {
      method: 'PUT',
      body: { communityId: linkedCommunityId.value || null },
    })
    notice.value = t('community.saved')
    await refresh()
  } catch {
    errorMessage.value = t('community.errors.generic')
  } finally {
    busy.value = ''
  }
}

const catalog = await useAsyncData('catalog-organizer', () =>
  requestFetch<{ data: { cities: { slug: string; nameFa: string; nameEn: string }[] } }>('/api/v1/catalog'),
)

const cityOptions = computed(() => [
  { value: '', label: t('discover.anyCity') },
  ...(catalog.data.value?.data.cities ?? []).map((city) => ({
    value: city.slug,
    label: ja.value ? city.nameFa : city.nameEn,
  })),
])

const formatOptions = computed(() => [
  { value: 'in_person', label: t('common.inPerson') },
  { value: 'online', label: t('common.online') },
  { value: 'hybrid', label: t('organizer.hybrid') },
])

const form = reactive({
  title: '',
  description: '',
  format: 'in_person',
  city: '',
  venueText: '',
  onlineUrl: '',
  capacityDefault: '20',
})

const series = reactive({
  enabled: false,
  frequency: 'weekly' as 'daily' | 'weekly' | 'monthly',
  interval: '1',
  weekdays: [] as number[],
  count: '0',
  until: '',
  durationMinutes: 60,
})

function syncFromEvent(value: OrganizerEvent | null) {
  if (!value) return
  form.title = value.title
  form.description = value.description
  form.format = value.format
  form.city = value.city?.slug ?? ''
  form.venueText = value.venueText ?? ''
  form.onlineUrl = '' // never prefilled: the join URL is fetched only for the owner on demand
  form.capacityDefault = String(value.capacityDefault)
  series.enabled = Boolean(value.series)
  if (value.series) {
    series.frequency = value.series.rule.frequency
    series.interval = String(value.series.rule.interval)
    series.weekdays = value.series.rule.weekdays ?? []
    series.count = String(value.series.rule.count ?? 0)
    series.until = value.series.rule.until ?? ''
    series.durationMinutes = value.series.durationMinutes
  }
}

watch(event, syncFromEvent, { immediate: true })

const busy = ref('')
const errorMessage = ref('')
const notice = ref('')

function errText(failure: unknown): string {
  const code = (failure as { data?: { error?: { code?: string } } })?.data?.error?.code
  if (code === 'REVISION_CONFLICT') return t('organizer.form.stale')
  if (code === 'CAPACITY_BELOW_REGISTRATIONS') return t('organizer.form.capacityBelow')
  return t('organizer.error')
}

async function saveContent() {
  if (!event.value) return
  busy.value = 'content'
  errorMessage.value = ''
  try {
    await $fetch(`/api/v1/me/organizer/events/${eventId.value}`, {
      method: 'PATCH',
      body: {
        title: form.title.trim(),
        description: form.description.trim(),
        format: form.format,
        city: form.city || null,
        venueText: form.venueText.trim() || null,
        capacityDefault: Number(form.capacityDefault),
        ...(form.onlineUrl.trim() ? { onlineUrl: form.onlineUrl.trim() } : {}),
      },
    })
    notice.value = t('organizer.saved')
    await refresh()
    show(t('organizer.saved'), { tone: 'success' })
  } catch (failure) {
    errorMessage.value = errText(failure)
  } finally {
    busy.value = ''
  }
}

async function publish() {
  busy.value = 'publish'
  errorMessage.value = ''
  try {
    const response = await $fetch<{ data: OrganizerEvent }>(`/api/v1/me/organizer/events/${eventId.value}/publish`, {
      method: 'POST',
      body: {},
    })
    notice.value = response.data.status === 'pending_review' ? t('organizer.pending_review') : t('organizer.published')
    await refresh()
  } catch (failure) {
    errorMessage.value = errText(failure)
  } finally {
    busy.value = ''
  }
}

const cancelReason = ref('')
const confirmingCancel = ref(false)

async function cancelEvent() {
  busy.value = 'cancel-event'
  errorMessage.value = ''
  try {
    await $fetch(`/api/v1/me/organizer/events/${eventId.value}/cancel`, {
      method: 'POST',
      body: { reason: cancelReason.value.trim() || null },
    })
    confirmingCancel.value = false
    notice.value = t('organizer.cancelled')
    await refresh()
  } catch (failure) {
    errorMessage.value = errText(failure)
  } finally {
    busy.value = ''
  }
}

async function saveOccurrence(
  payload: {
    startsAt: string
    endsAt: string
    capacity: number
    revision: number
  },
  occurrenceId: string,
) {
  busy.value = occurrenceId
  errorMessage.value = ''
  try {
    await $fetch(`/api/v1/me/organizer/events/${eventId.value}/occurrences/${occurrenceId}`, {
      method: 'PATCH',
      body: payload,
    })
    show(t('organizer.saved'), { tone: 'success' })
    await refresh()
  } catch (failure) {
    errorMessage.value = errText(failure)
  } finally {
    busy.value = ''
  }
}

async function cancelOccurrence(reason: string, occurrenceId: string) {
  busy.value = occurrenceId
  errorMessage.value = ''
  try {
    await $fetch(`/api/v1/me/organizer/events/${eventId.value}/occurrences/${occurrenceId}/cancel`, {
      method: 'POST',
      body: { reason: reason || null },
    })
    show(t('organizer.cancelled'), { tone: 'info' })
    await refresh()
  } catch (failure) {
    errorMessage.value = errText(failure)
  } finally {
    busy.value = ''
  }
}

const newOccurrence = reactive({ start: '', end: '', capacity: '' })

async function addOccurrence() {
  if (!event.value) return
  const startsAt = wallClockToIso(newOccurrence.start, event.value.timezone)
  const endsAt = wallClockToIso(newOccurrence.end, event.value.timezone)
  if (!startsAt || !endsAt) {
    errorMessage.value = t('organizer.form.invalidTime')
    return
  }
  busy.value = 'add-occurrence'
  errorMessage.value = ''
  try {
    await $fetch(`/api/v1/me/organizer/events/${eventId.value}/occurrences`, {
      method: 'POST',
      body: {
        startsAt,
        endsAt,
        ...(newOccurrence.capacity ? { capacity: Number(newOccurrence.capacity) } : {}),
      },
    })
    newOccurrence.start = ''
    newOccurrence.end = ''
    newOccurrence.capacity = ''
    notice.value = t('organizer.saved')
    await refresh()
  } catch (failure) {
    errorMessage.value = errText(failure)
  } finally {
    busy.value = ''
  }
}

const weekdays = computed(() =>
  Array.from({ length: 7 }, (_, index) => ({
    value: index,
    label: new Intl.DateTimeFormat(ja.value ? 'fa-IR' : 'en-US', { weekday: 'short' }).format(
      new Date(Date.UTC(2024, 0, 7 + index)),
    ),
  })),
)

async function saveSeries() {
  if (!event.value?.series) return
  if (!isValidIanaZone(event.value.timezone)) {
    errorMessage.value = t('organizer.form.invalidTime')
    return
  }
  busy.value = 'series'
  errorMessage.value = ''
  try {
    await $fetch(`/api/v1/me/organizer/events/${eventId.value}/series`, {
      method: 'PUT',
      body: {
        rule: {
          frequency: series.frequency,
          interval: Math.max(1, Number(series.interval) || 1),
          ...(series.frequency === 'weekly' ? { weekdays: series.weekdays } : {}),
          ...(Number(series.count) > 0 ? { count: Number(series.count) } : {}),
          ...(series.until ? { until: series.until } : {}),
        },
        durationMinutes: series.durationMinutes,
      },
    })
    notice.value = t('organizer.saved')
    await refresh()
  } catch (failure) {
    errorMessage.value = errText(failure)
  } finally {
    busy.value = ''
  }
}

function toggleWeekday(day: number) {
  series.weekdays = series.weekdays.includes(day)
    ? series.weekdays.filter((item) => item !== day)
    : [...series.weekdays, day].sort((a, b) => a - b)
}

const publicPath = computed(() => (event.value ? localePath(`/events/${event.value.slug}`) : ''))
</script>

<template>
  <div class="page-container py-8">
    <nav class="flex items-center gap-1.5 text-xs text-subtle">
      <NuxtLink :to="localePath('/organizer')" class="hover:text-ink">{{ t('organizer.title') }}</NuxtLink>
      <UiAppIcon name="chevron-right" :size="13" class="rtl:rotate-180" />
      <span class="truncate text-muted">{{ event?.title || t('organizer.manage') }}</span>
    </nav>

    <UiAppEmptyState
      v-if="!sessionPending && !authenticated"
      class="mt-8"
      icon="user"
      :title="t('organizer.signInRequired')"
    >
      <UiAppButton :to="localePath('/login')">{{ t('auth.verify') }}</UiAppButton>
    </UiAppEmptyState>

    <template v-else-if="event">
      <header class="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div class="flex flex-wrap items-center gap-2">
            <span class="rounded-pill bg-sunken px-2 py-0.5 text-2xs font-bold text-muted">
              {{ t(`organizer.${event.status}`) }}
            </span>
            <span class="text-2xs text-subtle">{{ event.timezone }}</span>
          </div>
          <h1 class="mt-1 text-3xl font-black text-ink">{{ event.title }}</h1>
        </div>
        <div class="flex flex-wrap gap-2">
          <UiAppButton v-if="event.status === 'published'" variant="secondary" :to="publicPath" icon="discover">
            {{ t('organizer.viewPublic') }}
          </UiAppButton>
          <UiAppButton
            v-if="['draft', 'pending_review', 'rejected', 'unpublished'].includes(event.status)"
            :loading="busy === 'publish'"
            icon="check"
            @click="publish"
          >
            {{ t('organizer.publish') }}
          </UiAppButton>
        </div>
      </header>

      <p class="mt-2 max-w-2xl text-xs text-muted">{{ t('organizer.publishHint') }}</p>
      <UiAppAlert v-if="errorMessage" class="mt-4" tone="danger" :title="t('organizer.error')">{{
        errorMessage
      }}</UiAppAlert>
      <UiAppAlert v-if="notice" class="mt-4" tone="success" :title="notice" />

      <section v-if="overview" class="mt-8 rounded-xl bg-raised p-5 ring-1 ring-subtle-line/70">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 class="text-lg font-extrabold text-ink">{{ t('organizer.registrations.title') }}</h2>
            <p class="mt-1 text-xs text-muted">{{ t('organizer.registrations.privacy') }}</p>
          </div>
          <span class="rounded-pill bg-sunken px-2.5 py-1 text-2xs font-bold text-muted">
            {{ t('organizer.registrations.fillRate', { rate: overview.stats.fillRate }) }}
          </span>
        </div>
        <dl class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <dt class="text-2xs font-semibold text-subtle">{{ t('organizer.registrations.confirmed') }}</dt>
            <dd class="mt-1 text-2xl font-black tabular-nums text-ink">{{ overview.stats.confirmed }}</dd>
          </div>
          <div>
            <dt class="text-2xs font-semibold text-subtle">{{ t('organizer.registrations.cancelledByUser') }}</dt>
            <dd class="mt-1 text-2xl font-black tabular-nums text-ink">{{ overview.stats.cancelledByUser }}</dd>
          </div>
          <div>
            <dt class="text-2xs font-semibold text-subtle">{{ t('organizer.registrations.cancelledByEvent') }}</dt>
            <dd class="mt-1 text-2xl font-black tabular-nums text-ink">{{ overview.stats.cancelledByEvent }}</dd>
          </div>
          <div>
            <dt class="text-2xs font-semibold text-subtle">{{ t('organizer.registrations.upcoming') }}</dt>
            <dd class="mt-1 text-2xl font-black tabular-nums text-ink">{{ overview.stats.upcomingOccurrences }}</dd>
          </div>
        </dl>
        <ul class="mt-5 flex flex-col gap-3">
          <li
            v-for="occurrence in overview.occurrences"
            :key="occurrence.id"
            class="rounded-lg border border-subtle-line p-3"
          >
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p class="text-sm font-bold text-ink">
                {{ formatEventDate(occurrence.startsAt, locale as 'fa' | 'en', eventTimezone).day }}
                {{ formatEventDate(occurrence.startsAt, locale as 'fa' | 'en', eventTimezone).month }}
                ·
                {{ formatEventDate(occurrence.startsAt, locale as 'fa' | 'en', eventTimezone).time }}
              </p>
              <span class="rounded-pill bg-sunken px-2 py-0.5 text-2xs font-bold text-muted">
                {{
                  t('organizer.registrations.countOf', {
                    registered: occurrence.registeredCount,
                    capacity: occurrence.capacity,
                  })
                }}
              </span>
              <span v-if="occurrence.hiddenCount" class="text-2xs text-subtle">
                {{ t('organizer.registrations.hidden', { count: occurrence.hiddenCount }) }}
              </span>
            </div>
            <div v-if="occurrence.attendees.length" class="mt-2 flex flex-wrap gap-1.5">
              <span
                v-for="(participant, index) in occurrence.attendees"
                :key="`${occurrence.id}-${index}`"
                class="rounded-pill bg-soft-brand px-2.5 py-1 text-2xs font-semibold text-brand-strong"
              >
                {{ participant.displayName || t('organizer.registrations.unnamed') }}
              </span>
            </div>
            <p v-else class="mt-2 text-xs text-subtle">{{ t('organizer.registrations.none') }}</p>
          </li>
        </ul>
      </section>

      <div class="mt-8 grid gap-8 lg:grid-cols-[1fr_20rem] lg:items-start">
        <div class="flex flex-col gap-8">
          <!-- content -->
          <section class="rounded-xl bg-raised p-5 ring-1 ring-subtle-line/70">
            <h2 class="text-lg font-extrabold text-ink">{{ t('organizer.editEvent') }}</h2>
            <form class="mt-4 flex flex-col gap-4" @submit.prevent="saveContent">
              <UiAppInput v-model="form.title" :label="t('organizer.form.title')" required />
              <div class="flex flex-col gap-1.5">
                <label for="edit-description" class="text-sm font-medium text-ink">{{
                  t('organizer.form.description')
                }}</label>
                <textarea
                  id="edit-description"
                  v-model="form.description"
                  rows="5"
                  class="rounded-md border border-strong bg-raised px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div class="grid gap-4 sm:grid-cols-2">
                <UiAppSelect v-model="form.format" :label="t('organizer.form.format')" :options="formatOptions" />
                <UiAppSelect v-model="form.city" :label="t('organizer.form.city')" :options="cityOptions" />
                <UiAppInput v-model="form.venueText" :label="t('organizer.form.venue')" />
                <UiAppInput v-model="form.onlineUrl" :label="t('organizer.form.onlineUrl')" placeholder="https://" />
                <UiAppInput v-model="form.capacityDefault" :label="t('organizer.capacityDefault')" />
              </div>
              <p class="text-2xs text-muted">{{ t('organizer.materialHint') }}</p>
              <div>
                <UiAppButton type="submit" :loading="busy === 'content'" icon="check">{{
                  t('common.save')
                }}</UiAppButton>
              </div>
            </form>
          </section>

          <!-- community link: the organizer's decision, never a manager's -->
          <section class="rounded-xl bg-raised p-5 ring-1 ring-subtle-line/70">
            <h2 class="text-lg font-extrabold text-ink">{{ t('community.linkEvent') }}</h2>
            <p class="mt-1 text-xs text-muted">{{ t('community.linkEventHint') }}</p>
            <div class="mt-4 flex flex-wrap items-end gap-3">
              <UiAppSelect
                v-model="linkedCommunityId"
                :label="t('communities.title')"
                :options="communityOptions"
                class="min-w-[14rem] flex-1"
              />
              <UiAppButton :loading="busy === 'community'" @click="saveCommunityLink">{{
                t('common.save')
              }}</UiAppButton>
            </div>
          </section>

          <!-- occurrences -->
          <section class="rounded-xl bg-raised p-5 ring-1 ring-subtle-line/70">
            <h2 class="text-lg font-extrabold text-ink">{{ t('organizer.occurrences') }}</h2>
            <p class="mt-1 text-xs text-muted">{{ t('organizer.occurrencesHint') }}</p>
            <ul class="mt-4 flex flex-col gap-3">
              <OrganizerOccurrenceRow
                v-for="occurrence in occurrences"
                :key="occurrence.id"
                :occurrence="occurrence"
                :timezone="eventTimezone"
                :busy="busy === occurrence.id"
                @save="(payload) => saveOccurrence(payload, occurrence.id)"
                @cancel="(reason) => cancelOccurrence(reason, occurrence.id)"
              />
            </ul>

            <form
              class="mt-5 grid gap-3 rounded-lg bg-sunken p-3 sm:grid-cols-[1fr_1fr_6rem_auto]"
              @submit.prevent="addOccurrence"
            >
              <div class="flex flex-col gap-1">
                <label for="new-start" class="text-2xs font-semibold text-subtle">{{
                  t('organizer.form.startAt')
                }}</label>
                <input
                  id="new-start"
                  v-model="newOccurrence.start"
                  type="datetime-local"
                  class="h-9 rounded-md border border-strong bg-raised px-2 text-xs"
                />
              </div>
              <div class="flex flex-col gap-1">
                <label for="new-end" class="text-2xs font-semibold text-subtle">{{ t('organizer.form.endAt') }}</label>
                <input
                  id="new-end"
                  v-model="newOccurrence.end"
                  type="datetime-local"
                  class="h-9 rounded-md border border-strong bg-raised px-2 text-xs"
                />
              </div>
              <div class="flex flex-col gap-1">
                <label for="new-cap" class="text-2xs font-semibold text-subtle">{{ t('organizer.capacity') }}</label>
                <input
                  id="new-cap"
                  v-model="newOccurrence.capacity"
                  type="text"
                  inputmode="numeric"
                  class="h-9 rounded-md border border-strong bg-raised px-2 text-xs"
                />
              </div>
              <div class="flex items-end">
                <UiAppButton type="submit" size="sm" :loading="busy === 'add-occurrence'" icon="calendar-plus">
                  {{ t('organizer.addOccurrence') }}
                </UiAppButton>
              </div>
            </form>
          </section>

          <!-- series -->
          <section v-if="event?.series" class="rounded-xl bg-raised p-5 ring-1 ring-subtle-line/70">
            <h2 class="text-lg font-extrabold text-ink">{{ t('organizer.series') }}</h2>
            <p class="mt-1 text-xs text-muted">{{ t('organizer.seriesHint') }}</p>
            <form class="mt-4 grid gap-3 sm:grid-cols-2" @submit.prevent="saveSeries">
              <UiAppSelect
                v-model="series.frequency"
                :label="t('organizer.frequency')"
                :options="[
                  { value: 'daily', label: t('organizer.daily') },
                  { value: 'weekly', label: t('organizer.weekly') },
                  { value: 'monthly', label: t('organizer.monthly') },
                ]"
              />
              <UiAppInput v-model="series.interval" :label="t('organizer.interval')" />
              <UiAppInput v-model="series.count" :label="t('organizer.count')" />
              <div class="flex flex-col gap-1.5">
                <label for="series-until" class="text-sm font-medium text-ink">{{ t('organizer.until') }}</label>
                <input
                  id="series-until"
                  v-model="series.until"
                  type="date"
                  class="h-11 rounded-md border border-strong bg-raised px-3 text-sm"
                />
              </div>
              <fieldset v-if="series.frequency === 'weekly'" class="sm:col-span-2">
                <legend class="mb-2 text-xs font-semibold text-ink">{{ t('organizer.weekdays') }}</legend>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    v-for="day in weekdays"
                    :key="day.value"
                    type="button"
                    class="rounded-pill px-2.5 py-1 text-xs font-semibold ring-1"
                    :class="
                      series.weekdays.includes(day.value)
                        ? 'bg-brand text-brand-on ring-brand'
                        : 'bg-sunken text-muted ring-subtle-line'
                    "
                    :aria-pressed="series.weekdays.includes(day.value)"
                    @click="toggleWeekday(day.value)"
                  >
                    {{ day.label }}
                  </button>
                </div>
              </fieldset>
              <div class="sm:col-span-2">
                <UiAppButton type="submit" :loading="busy === 'series'" icon="check">{{
                  t('organizer.updateSeries')
                }}</UiAppButton>
              </div>
            </form>
          </section>
        </div>

        <!-- danger zone -->
        <aside class="rounded-xl bg-raised p-5 ring-1 ring-danger/20">
          <h2 class="text-base font-extrabold text-danger">{{ t('organizer.cancelEvent') }}</h2>
          <p class="mt-1 text-xs text-muted">{{ t('organizer.cancelConfirm') }}</p>
          <template v-if="!eventCancelled">
            <div v-if="!confirmingCancel" class="mt-3">
              <UiAppButton variant="secondary" block icon="close" @click="confirmingCancel = true">
                {{ t('organizer.cancelEvent') }}
              </UiAppButton>
            </div>
            <div v-else class="mt-3 flex flex-col gap-2">
              <UiAppInput v-model="cancelReason" :label="t('organizer.cancelReason')" />
              <UiAppButton variant="secondary" :loading="busy === 'cancel-event'" icon="close" @click="cancelEvent">
                {{ t('common.confirm') }}
              </UiAppButton>
              <UiAppButton variant="ghost" size="sm" @click="confirmingCancel = false">{{
                t('common.cancel')
              }}</UiAppButton>
            </div>
          </template>
          <p v-else class="mt-3 text-xs font-semibold text-danger">{{ t('organizer.cancelled') }}</p>
        </aside>
      </div>
    </template>
  </div>
</template>
