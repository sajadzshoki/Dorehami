<script setup lang="ts">
// Organizer workspace: activation, the event list, and the way in to creation.
// Every control here maps to an API call that exists; there are no placeholders.
import type { OrganizerEvent, OrganizerProfile } from '~/types/events'
import type { OrganizerWorkspaceCounts } from '~/types/admin'
import { formatEventDate } from '~/utils/datetime'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const requestFetch = useRequestFetch()
const { authenticated, pending: sessionPending } = useSession()

useSeoMeta({
  title: () => t('meta.organizer.title'),
  description: () => t('meta.organizer.description'),
  robots: 'noindex, nofollow',
})

const { data: profileData, refresh: refreshProfile } = await useAsyncData(
  'organizer-profile',
  async () => {
    if (!authenticated.value) return { profile: null as OrganizerProfile | null, counts: null }
    const response = await requestFetch<{
      data: { profile: OrganizerProfile | null; counts: OrganizerWorkspaceCounts }
    }>('/api/v1/me/organizer')
    return response.data
  },
  { watch: [authenticated] },
)

const { data: eventsData, refresh: refreshEvents } = await useAsyncData(
  'organizer-events',
  async () => {
    if (!authenticated.value || !profileData.value?.profile) return { items: [] as OrganizerEvent[] }
    const response = await requestFetch<{ data: { items: OrganizerEvent[] } }>('/api/v1/me/organizer/events')
    return response.data
  },
  { watch: [authenticated, () => profileData.value?.profile?.userId] },
)

const profile = computed(() => profileData.value?.profile ?? null)
const counts = computed(() => profileData.value?.counts ?? null)
const events = computed(() => eventsData.value?.items ?? [])

const displayName = ref('')
const busy = ref(false)
const error = ref('')

async function activate() {
  error.value = ''
  if (displayName.value.trim().length < 2) {
    error.value = t('organizer.nameRequired')
    return
  }
  busy.value = true
  try {
    await $fetch('/api/v1/me/organizer', { method: 'POST', body: { displayName: displayName.value.trim() } })
    await refreshProfile()
    await refreshEvents()
  } catch {
    error.value = t('organizer.error')
  } finally {
    busy.value = false
  }
}

function statusLabel(status: OrganizerEvent['status']) {
  return t(`organizer.${status}`)
}

function nextLabel(event: OrganizerEvent): string {
  const next = event.occurrences.find(
    (occurrence) => occurrence.status === 'scheduled' && new Date(occurrence.startsAt).getTime() > Date.now(),
  )
  if (!next) return t('event.noUpcoming')
  const parts = formatEventDate(next.startsAt, locale.value as 'fa' | 'en', event.timezone)
  return `${parts.weekday} ${parts.day} ${parts.month} · ${parts.time}`
}

function statusTone(status: OrganizerEvent['status']) {
  if (status === 'published') return 'bg-success/10 text-success'
  if (status === 'cancelled') return 'bg-danger/10 text-danger'
  if (status === 'pending_review') return 'bg-warning/10 text-warning'
  return 'bg-sunken text-muted'
}
</script>

<template>
  <div class="page-container py-8">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-brand-strong">
          {{ t('nav.organizer') }}
        </p>
        <h1 class="mt-1 text-3xl font-black text-ink">{{ t('organizer.title') }}</h1>
        <p class="mt-2 max-w-2xl text-sm text-muted">{{ t('organizer.lead') }}</p>
      </div>
      <div v-if="profile" class="flex flex-wrap gap-2">
        <UiAppButton variant="secondary" :to="localePath('/organizer/profile')" icon="user">
          {{ t('organizer.profile.title') }}
        </UiAppButton>
        <UiAppButton variant="secondary" :to="localePath('/organizer/communities')" icon="communities">
          {{ t('organizer.communities.title') }}
        </UiAppButton>
        <UiAppButton v-if="!profile.suspended" :to="localePath('/organizer/events/new')" icon="calendar-plus">
          {{ t('organizer.newEvent') }}
        </UiAppButton>
      </div>
    </header>

    <UiAppEmptyState
      v-if="!sessionPending && !authenticated"
      class="mt-8"
      icon="user"
      :title="t('organizer.signInRequired')"
      :body="t('auth.lead')"
    >
      <UiAppButton :to="localePath('/login')">{{ t('auth.verify') }}</UiAppButton>
    </UiAppEmptyState>

    <template v-else-if="authenticated">
      <section v-if="!profile" class="mt-8 max-w-xl rounded-xl bg-raised p-6 ring-1 ring-subtle-line/70">
        <h2 class="text-xl font-extrabold text-ink">{{ t('organizer.activateTitle') }}</h2>
        <p class="mt-1 text-sm text-muted">{{ t('organizer.activateLead') }}</p>
        <form class="mt-4 flex flex-col gap-3" @submit.prevent="activate">
          <UiAppInput v-model="displayName" :label="t('organizer.displayName')" required />
          <UiAppAlert v-if="error" tone="danger" :title="t('organizer.error')">{{ error }}</UiAppAlert>
          <UiAppButton type="submit" :loading="busy" icon="check">{{ t('organizer.activate') }}</UiAppButton>
        </form>
      </section>

      <template v-else>
        <UiAppAlert v-if="profile.suspended" class="mt-6" tone="warning" :title="t('organizer.title')">
          {{ t('organizer.suspended') }}
        </UiAppAlert>

        <div class="mt-6 flex flex-wrap items-center gap-3 rounded-lg bg-raised p-4 ring-1 ring-subtle-line/70">
          <UiAppAvatar :name="profile.displayName" size="lg" />
          <div class="min-w-0 flex-1">
            <p class="text-sm font-extrabold text-ink">{{ profile.displayName }}</p>
            <p class="text-xs text-muted">
              {{ t('organizer.trust') }}:
              {{ profile.trustLevel === 'established' ? t('organizer.trustEstablished') : t('organizer.trustNew') }}
            </p>
            <span
              class="mt-1 inline-block rounded-pill px-2 py-0.5 text-2xs font-bold"
              :class="
                profile.verificationStatus === 'verified'
                  ? 'bg-success-soft text-success'
                  : profile.verificationStatus === 'pending'
                    ? 'bg-warning-soft text-warning'
                    : 'bg-sunken text-muted'
              "
            >
              {{ t(`organizer.verification.${profile.verificationStatus}`) }}
            </span>
          </div>
        </div>

        <dl v-if="counts" class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div class="rounded-lg bg-raised p-4 ring-1 ring-subtle-line/70">
            <dt class="text-2xs font-semibold text-subtle">{{ t('organizer.counts.events') }}</dt>
            <dd class="mt-1 text-2xl font-black tabular-nums text-ink">
              {{ formatNumber(counts.events, locale as 'fa' | 'en') }}
            </dd>
          </div>
          <div class="rounded-lg bg-raised p-4 ring-1 ring-subtle-line/70">
            <dt class="text-2xs font-semibold text-subtle">{{ t('organizer.counts.registrations') }}</dt>
            <dd class="mt-1 text-2xl font-black tabular-nums text-ink">
              {{ formatNumber(counts.upcomingRegistrations, locale as 'fa' | 'en') }}
            </dd>
          </div>
          <div class="rounded-lg bg-raised p-4 ring-1 ring-subtle-line/70">
            <dt class="text-2xs font-semibold text-subtle">{{ t('organizer.counts.communities') }}</dt>
            <dd class="mt-1 text-2xl font-black tabular-nums text-ink">
              {{ formatNumber(counts.communities, locale as 'fa' | 'en') }}
            </dd>
          </div>
        </dl>

        <section class="mt-8">
          <h2 class="text-xl font-extrabold text-ink">{{ t('organizer.myEvents') }}</h2>
          <UiAppEmptyState v-if="events.length === 0" class="mt-4" icon="calendar" :title="t('organizer.noEvents')" />
          <ul v-else class="mt-4 flex flex-col gap-3">
            <li
              v-for="event in events"
              :key="event.id"
              class="flex flex-wrap items-center gap-4 rounded-lg bg-raised p-4 ring-1 ring-subtle-line/70"
            >
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="rounded-pill px-2 py-0.5 text-2xs font-bold" :class="statusTone(event.status)">
                    {{ statusLabel(event.status) }}
                  </span>
                  <span class="text-2xs text-subtle"
                    >{{ t('organizer.capacity') }}:
                    {{ formatNumber(event.capacityDefault, locale as 'fa' | 'en') }}</span
                  >
                </div>
                <p class="mt-1 truncate text-base font-bold text-ink">{{ event.title }}</p>
                <p class="text-xs text-muted">{{ nextLabel(event) }}</p>
              </div>
              <div class="flex flex-wrap gap-2">
                <UiAppButton
                  v-if="event.status === 'published' || event.status === 'cancelled'"
                  variant="secondary"
                  size="sm"
                  :to="localePath(`/events/${event.slug}`)"
                >
                  {{ t('organizer.viewPublic') }}
                </UiAppButton>
                <UiAppButton size="sm" :to="localePath(`/organizer/events/${event.id}`)" icon="settings">
                  {{ t('organizer.manage') }}
                </UiAppButton>
              </div>
            </li>
          </ul>
        </section>
      </template>
    </template>
  </div>
</template>
