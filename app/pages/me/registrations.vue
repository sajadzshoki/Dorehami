<script setup lang="ts">
// My gatherings: every registration, its status, and the one action the attendee
// owns — cancelling before the session starts. No organizer-only data here.
import type { RegistrationView } from '~/types/events'
import { formatEventDate } from '~/utils/datetime'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const requestFetch = useRequestFetch()
const { authenticated, pending: sessionPending } = useSession()
const { show } = useAppToast()

useSeoMeta({
  title: () => t('meta.registrations.title'),
  description: () => t('meta.registrations.description'),
  robots: 'noindex, nofollow',
})

const { data, refresh } = await useAsyncData(
  'my-registrations',
  async () => {
    if (!authenticated.value) return { items: [] as RegistrationView[] }
    const response = await requestFetch<{ data: { items: RegistrationView[] } }>('/api/v1/me/registrations')
    return response.data
  },
  { watch: [authenticated] },
)

const items = computed(() => data.value?.items ?? [])
const now = Date.now()
const upcoming = computed(() => items.value.filter((item) => new Date(item.occurrence.startsAt).getTime() > now))
const past = computed(() => items.value.filter((item) => new Date(item.occurrence.startsAt).getTime() <= now))
const busy = ref('')
const error = ref('')

function when(item: RegistrationView): string {
  const parts = formatEventDate(item.occurrence.startsAt, locale.value as 'fa' | 'en', item.event.timezone)
  return `${parts.weekday} ${parts.day} ${parts.month} · ${parts.time}`
}

function statusLabel(item: RegistrationView): string {
  if (item.status === 'cancelled_by_event') return t('registrations.cancelledByEvent')
  if (item.status === 'cancelled_by_user') return t('registrations.cancelled')
  return t('event.joinedCta')
}

async function cancel(item: RegistrationView) {
  busy.value = item.id
  error.value = ''
  try {
    await $fetch(`/api/v1/me/registrations/${item.id}`, { method: 'DELETE' })
    show(t('event.notice.cancelled'), { tone: 'info' })
    await refresh()
  } catch {
    error.value = t('event.errors.generic')
  } finally {
    busy.value = ''
  }
}
</script>

<template>
  <div class="page-container py-8">
    <header>
      <p class="text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-brand-strong">
        {{ t('nav.yourEvents') }}
      </p>
      <h1 class="mt-1 text-3xl font-black text-ink">{{ t('registrations.title') }}</h1>
      <p class="mt-2 text-sm text-muted">{{ t('registrations.lead') }}</p>
    </header>

    <UiAppEmptyState
      v-if="!sessionPending && !authenticated"
      class="mt-8"
      icon="user"
      :title="t('registrations.signIn')"
    >
      <UiAppButton :to="localePath('/login?redirect=/me/registrations')">{{ t('auth.verify') }}</UiAppButton>
    </UiAppEmptyState>

    <template v-else-if="authenticated">
      <UiAppAlert v-if="error" class="mt-4" tone="danger" :title="t('organizer.error')">{{ error }}</UiAppAlert>

      <UiAppEmptyState v-if="items.length === 0" class="mt-8" icon="ticket" :title="t('registrations.empty')">
        <UiAppButton :to="localePath('/discover')">{{ t('registrations.emptyCta') }}</UiAppButton>
      </UiAppEmptyState>

      <template v-else>
        <section v-if="upcoming.length" class="mt-8">
          <h2 class="text-lg font-extrabold text-ink">{{ t('registrations.upcoming') }}</h2>
          <ul class="mt-3 flex flex-col gap-3">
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
                <p
                  class="mt-0.5 text-2xs font-semibold"
                  :class="item.status === 'confirmed' ? 'text-success' : 'text-danger'"
                >
                  {{ statusLabel(item) }}
                </p>
              </div>
              <UiAppButton
                v-if="item.canCancel"
                variant="secondary"
                size="sm"
                icon="close"
                :loading="busy === item.id"
                @click="cancel(item)"
              >
                {{ t('registrations.cancel') }}
              </UiAppButton>
            </li>
          </ul>
        </section>

        <section v-if="past.length" class="mt-10">
          <h2 class="text-lg font-extrabold text-ink">{{ t('registrations.past') }}</h2>
          <ul class="mt-3 flex flex-col gap-2">
            <li
              v-for="item in past"
              :key="item.id"
              class="flex flex-wrap items-center gap-3 rounded-lg bg-sunken/60 p-3"
            >
              <div class="min-w-0 flex-1">
                <NuxtLink
                  :to="localePath(`/events/${item.event.slug}`)"
                  class="block truncate text-sm font-bold text-ink"
                >
                  {{ item.event.title }}
                </NuxtLink>
                <p class="text-xs text-muted">{{ when(item) }} · {{ statusLabel(item) }}</p>
              </div>
            </li>
          </ul>
        </section>
      </template>
    </template>
  </div>
</template>
