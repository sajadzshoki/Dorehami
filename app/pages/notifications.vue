<script setup lang="ts">
// Notification centre. Every item is a durable in-app record; opening one marks
// it read, and "mark all" is a single request. This page is private: it is
// noindex, lives under the authenticated shell and its API response is no-store.
import type { NotificationItem, NotificationListResponse } from '~/types/notifications'
import type { SessionResponse } from '~/types/events'
import { formatDate } from '~/utils/datetime'

definePageMeta({ layout: 'app' })

const { t, te, locale } = useI18n()
const localePath = useLocalePath()
const { authenticated } = useSession()
const { refreshUnread } = useUnreadCount()
const { show } = useAppToast()
const requestFetch = useRequestFetch()

useSeoMeta({
  title: () => t('meta.notifications.title'),
  description: () => t('meta.notifications.description'),
  robots: 'noindex',
})

const { data, pending, refresh } = await useAsyncData<{
  items: NotificationItem[]
  unreadCount: number
  authenticated: boolean
}>(
  'notifications',
  async () => {
    // Read the session in this same handler: a sibling `useSession()` handler may
    // still be in flight, which would make SSR render the signed-out state for a
    // signed-in user. One sequential read keeps the first HTML correct.
    const session = await requestFetch<SessionResponse>('/api/v1/auth/session')
    if (!session.data.authenticated) return { items: [], unreadCount: 0, authenticated: false }
    const response = await requestFetch<NotificationListResponse>('/api/v1/notifications?limit=50')
    return { ...response.data, authenticated: true }
  },
  { default: () => ({ items: [], unreadCount: 0, authenticated: false }), watch: [authenticated] },
)

const pageAuthenticated = computed(() => data.value?.authenticated ?? authenticated.value)
const items = computed(() => data.value?.items ?? [])
const unread = computed(() => data.value?.unreadCount ?? 0)
const filter = ref<'all' | 'unread'>('all')
const filters = computed(() => [
  { id: 'all' as const, label: t('notifications.filterAll') },
  { id: 'unread' as const, label: t('notifications.filterUnread') },
])
const visible = computed(() => (filter.value === 'unread' ? items.value.filter((item) => !item.readAt) : items.value))
const marking = ref(false)

function title(item: NotificationItem): string {
  const key = `notifications.types.${item.type}`
  return te(key) ? t(key) : t('notifications.types.unknown')
}

function context(item: NotificationItem): string {
  const payload = item.payload ?? {}
  for (const key of ['eventTitle', 'communityName', 'name']) {
    const value = payload[key]
    if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 120)
  }
  return ''
}

function icon(item: NotificationItem) {
  if (item.type.startsWith('registration.')) return 'ticket' as const
  if (item.type.startsWith('event.') || item.type.startsWith('occurrence.')) return 'calendar-day' as const
  if (item.type.startsWith('community.')) return 'communities' as const
  if (item.type.startsWith('post.')) return 'community' as const
  return 'bell' as const
}

function timeAgo(value: string): string {
  const date = new Date(value)
  const seconds = Math.round((date.getTime() - Date.now()) / 1000)
  const relative = new Intl.RelativeTimeFormat(locale.value === 'en' ? 'en' : 'fa-IR', { numeric: 'auto' })
  if (Math.abs(seconds) < 60) return relative.format(seconds, 'second')
  const minutes = Math.round(seconds / 60)
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute')
  const hours = Math.round(minutes / 60)
  if (Math.abs(hours) < 24) return relative.format(hours, 'hour')
  const days = Math.round(hours / 24)
  if (Math.abs(days) < 7) return relative.format(days, 'day')
  return formatDate(date, locale.value === 'en' ? 'en' : 'fa')
}

async function markRead(ids?: string[]) {
  if (!pageAuthenticated.value || marking.value) return
  marking.value = true
  try {
    await $fetch('/api/v1/notifications/read', {
      method: 'POST',
      body: ids?.length ? { ids } : {},
    })
    await Promise.all([refresh(), refreshUnread()])
    if (ids?.length === 1) show(t('notifications.markedRead'), { tone: 'success' })
    else show(t('notifications.allMarkedRead'), { tone: 'success' })
  } catch {
    show(t('notifications.markFailed'), { tone: 'danger' })
  } finally {
    marking.value = false
  }
}

function readOnOpen(item: NotificationItem) {
  if (!item.readAt) void markRead([item.id])
}
</script>

<template>
  <div class="pb-4">
    <header class="max-w-[55ch]">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 class="text-3xl font-black leading-tight tracking-tight text-ink">
            {{ t('notifications.title') }}
          </h1>
          <p class="mt-1.5 text-sm text-muted">{{ t('notifications.lead') }}</p>
        </div>
        <UiAppButton
          v-if="pageAuthenticated"
          :to="localePath('/app/preferences')"
          variant="ghost"
          size="sm"
          icon="settings"
        >
          {{ t('notifications.preferencesLink') }}
        </UiAppButton>
      </div>
    </header>

    <div v-if="pending && !data" class="mt-6 space-y-3" aria-busy="true">
      <div v-for="index in 3" :key="index" class="h-20 animate-pulse rounded-xl bg-sunken" />
    </div>

    <section
      v-else-if="!pageAuthenticated"
      class="mt-6 rounded-xl bg-raised p-6 ring-1 ring-subtle-line/70"
      aria-labelledby="notif-signed-out"
    >
      <h2 id="notif-signed-out" class="text-lg font-extrabold text-ink">{{ t('notifications.signedOutTitle') }}</h2>
      <p class="mt-1.5 max-w-[50ch] text-sm leading-relaxed text-muted">
        {{ t('notifications.signedOutBody') }}
      </p>
      <UiAppButton class="mt-4" :to="localePath('/login?redirect=/notifications')" variant="primary">
        {{ t('auth.loginCta') }}
      </UiAppButton>
    </section>

    <template v-else>
      <div class="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div class="inline-flex rounded-pill border border-subtle-line bg-raised p-1" role="tablist">
          <button
            v-for="option in filters"
            :key="option.id"
            type="button"
            role="tab"
            :aria-selected="filter === option.id"
            class="rounded-pill px-3.5 py-1.5 text-xs font-bold transition-colors"
            :class="filter === option.id ? 'bg-accent-soft text-brand-strong' : 'text-muted hover:text-ink'"
            @click="filter = option.id"
          >
            {{ option.label }}
            <span v-if="option.id === 'unread' && unread > 0" class="ms-1 text-2xs text-brand-strong">
              ({{ formatNumber(unread, locale) }})
            </span>
          </button>
        </div>
        <UiAppButton v-if="unread > 0" variant="ghost" size="sm" icon="check" :loading="marking" @click="markRead()">
          {{ t('notifications.markAll') }}
        </UiAppButton>
      </div>

      <div v-if="pending && items.length === 0" class="mt-4 space-y-3" aria-busy="true">
        <div v-for="index in 4" :key="index" class="h-20 animate-pulse rounded-xl bg-sunken" />
      </div>

      <UiAppEmptyState
        v-else-if="visible.length === 0"
        class="mt-4"
        icon="bell"
        :title="filter === 'unread' ? t('notifications.emptyUnreadTitle') : t('notifications.emptyTitle')"
        :body="filter === 'unread' ? t('notifications.emptyUnreadBody') : t('notifications.emptyBody')"
      />

      <ul v-else class="mt-4 flex flex-col gap-2.5">
        <li v-for="item in visible" :key="item.id">
          <article
            class="group flex items-start gap-3 rounded-xl bg-raised p-3.5 ring-1 transition-colors sm:p-4"
            :class="item.readAt ? 'ring-subtle-line/60' : 'ring-brand/25 bg-brand-soft/30'"
          >
            <span
              class="mt-0.5 grid size-9 shrink-0 place-items-center rounded-pill"
              :class="item.readAt ? 'bg-sunken text-subtle' : 'bg-brand-soft text-brand-strong'"
            >
              <UiAppIcon :name="icon(item)" :size="18" />
            </span>

            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span v-if="!item.readAt" class="size-1.5 rounded-pill bg-brand" aria-hidden="true" />
                <h2 class="text-sm font-extrabold text-ink">{{ title(item) }}</h2>
                <time class="text-2xs text-subtle" :datetime="item.createdAt">{{ timeAgo(item.createdAt) }}</time>
              </div>
              <p v-if="context(item)" class="mt-1 truncate text-xs font-medium text-muted">{{ context(item) }}</p>

              <div class="mt-2 flex flex-wrap items-center gap-2">
                <NuxtLink
                  v-if="item.linkPath"
                  :to="localePath(item.linkPath)"
                  class="inline-flex items-center gap-1 text-xs font-bold text-brand-strong hover:underline"
                  @click="readOnOpen(item)"
                >
                  {{ t('notifications.open') }}
                  <UiAppIcon :name="$i18n.locale === 'fa' ? 'arrow-left' : 'arrow-right'" :size="13" />
                </NuxtLink>
                <button
                  v-if="!item.readAt"
                  type="button"
                  class="text-2xs font-semibold text-subtle hover:text-ink"
                  :disabled="marking"
                  @click="markRead([item.id])"
                >
                  {{ t('notifications.markRead') }}
                </button>
              </div>
            </div>
          </article>
        </li>
      </ul>

      <p class="mt-5 text-2xs leading-relaxed text-subtle">{{ t('notifications.retentionNote') }}</p>
      <NotificationsPreferencesPanel class="mt-4" />
    </template>
  </div>
</template>
