<script setup lang="ts">
// Admin dashboard: every number is a live count from the database. There are no
// trend placeholders: when a count is zero it says zero.
import type { AdminDashboard } from '~/types/admin'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const requestFetch = useRequestFetch()

definePageMeta({ layout: 'admin' })
useSeoMeta({ title: () => t('meta.admin.dashboard'), robots: 'noindex' })

const { data, error } = await useAsyncData('admin-dashboard', () =>
  requestFetch<{ data: AdminDashboard }>('/api/v1/admin/dashboard'),
)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Not found' })
const dashboard = computed(() => data.value?.data)

const groups = computed(() => {
  const value = dashboard.value
  if (!value) return []
  return [
    {
      title: t('admin.dashboard.users'),
      to: '/admin/users',
      stats: [
        { label: t('admin.dashboard.total'), value: value.users.total },
        { label: t('admin.dashboard.active'), value: value.users.active },
        { label: t('admin.dashboard.suspended'), value: value.users.suspended },
      ],
    },
    {
      title: t('admin.dashboard.organizers'),
      to: '/admin/organizers',
      stats: [
        { label: t('admin.dashboard.total'), value: value.organizers.total },
        { label: t('admin.dashboard.pendingVerification'), value: value.organizers.pendingVerification },
        { label: t('admin.dashboard.suspended'), value: value.organizers.suspended },
      ],
    },
    {
      title: t('admin.dashboard.events'),
      to: '/admin/events',
      stats: [
        { label: t('admin.dashboard.pendingReview'), value: value.events.pendingReview },
        { label: t('admin.dashboard.published'), value: value.events.published },
        { label: t('admin.dashboard.draft'), value: value.events.draft },
        { label: t('admin.status.cancelled'), value: value.events.cancelled },
      ],
    },
    {
      title: t('admin.dashboard.communities'),
      to: '/admin/communities',
      stats: [
        { label: t('admin.dashboard.pendingReview'), value: value.communities.pendingReview },
        { label: t('admin.dashboard.published'), value: value.communities.published },
        { label: t('admin.dashboard.suspended'), value: value.communities.suspended },
      ],
    },
    {
      title: t('admin.dashboard.reports'),
      to: '/admin/reports',
      stats: [
        { label: t('admin.dashboard.open'), value: value.reports.open },
        { label: t('admin.dashboard.underReview'), value: value.reports.underReview },
      ],
    },
    {
      title: t('admin.dashboard.registrations'),
      to: '/admin/events',
      stats: [{ label: t('admin.dashboard.confirmedUpcoming'), value: value.registrations.confirmedUpcoming }],
    },
  ]
})

function formatDate(value: string) {
  return new Intl.DateTimeFormat(locale.value === 'fa' ? 'fa-IR' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-3xl font-black tracking-tight text-ink">{{ t('admin.dashboard.title') }}</h1>
        <p class="mt-1 text-sm text-muted">{{ t('admin.dashboard.lead') }}</p>
      </div>
      <UiAppButton :to="localePath('/admin/audit')" variant="secondary" icon="list">
        {{ t('admin.dashboard.auditCta') }}
      </UiAppButton>
    </header>

    <div v-if="dashboard" class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <NuxtLink
        v-for="group in groups"
        :key="group.title"
        :to="localePath(group.to)"
        class="rounded-xl bg-raised p-5 ring-1 ring-subtle-line/70 transition-shadow hover:shadow-2"
      >
        <h2 class="text-sm font-bold text-ink">{{ group.title }}</h2>
        <dl class="mt-3 grid grid-cols-2 gap-3">
          <div v-for="stat in group.stats" :key="stat.label">
            <dt class="text-2xs font-semibold uppercase tracking-wide text-subtle">{{ stat.label }}</dt>
            <dd class="mt-0.5 text-2xl font-black tabular-nums text-ink">
              {{ formatNumber(stat.value, locale as 'fa' | 'en') }}
            </dd>
          </div>
        </dl>
      </NuxtLink>
    </div>

    <section aria-labelledby="recent-audit">
      <div class="mb-3 flex items-center justify-between gap-2">
        <h2 id="recent-audit" class="text-lg font-extrabold text-ink">{{ t('admin.dashboard.recentAudit') }}</h2>
        <NuxtLink :to="localePath('/admin/audit')" class="text-sm font-bold text-brand-strong hover:underline">
          {{ t('admin.dashboard.allAudit') }}
        </NuxtLink>
      </div>
      <UiAppEmptyState v-if="!dashboard?.recentAudit.length" icon="list" :title="t('admin.audit.empty')" />
      <ul v-else class="overflow-hidden rounded-xl bg-raised ring-1 ring-subtle-line/70">
        <li
          v-for="row in dashboard.recentAudit"
          :key="row.id"
          class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-subtle-line/60 p-4 last:border-b-0"
        >
          <code class="rounded-sm bg-sunken px-1.5 py-0.5 text-xs font-bold text-ink">{{ row.action }}</code>
          <span class="text-xs text-muted">{{ row.actor?.displayName || t('admin.audit.systemActor') }}</span>
          <span class="ms-auto text-xs text-subtle">{{ formatDate(row.createdAt) }}</span>
        </li>
      </ul>
    </section>
  </div>
</template>
