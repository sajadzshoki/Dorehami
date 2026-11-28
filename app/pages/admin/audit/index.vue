<script setup lang="ts">
// Read-only audit feed. Rows carry actor, action, target and a tiny metadata map;
// the API never exposes IP hashes, sessions, OTP codes or free-text reasons.
import type { AdminAuditRow, Paged } from '~/types/admin'

const { t, locale } = useI18n()
const requestFetch = useRequestFetch()

definePageMeta({ layout: 'admin' })
useSeoMeta({ title: () => t('meta.admin.audit'), robots: 'noindex' })

const action = ref('')
const targetType = ref('')
const page = ref(1)
const { data, refresh, pending, error } = await useAsyncData(
  'admin-audit',
  () =>
    requestFetch<{ data: Paged<AdminAuditRow> }>('/api/v1/admin/audit-logs', {
      query: {
        ...(action.value ? { action: action.value } : {}),
        ...(targetType.value ? { targetType: targetType.value } : {}),
        page: page.value,
        pageSize: 50,
      },
    }),
  { watch: [page] },
)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Not found' })
const result = computed(() => data.value?.data)

const targetOptions = computed(() => [
  { value: '', label: t('admin.audit.allTargets') },
  ...['user', 'organizer_profile', 'event', 'community', 'content_report', 'system_setting', 'category', 'city'].map(
    (value) => ({ value, label: value }),
  ),
])

function applyFilters() {
  page.value = 1
  refresh()
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(locale.value === 'fa' ? 'fa-IR' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'medium',
  }).format(new Date(value))
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <header>
      <h1 class="text-3xl font-black tracking-tight text-ink">{{ t('admin.audit.title') }}</h1>
      <p class="mt-1 text-sm text-muted">{{ t('admin.audit.lead') }}</p>
    </header>

    <form class="flex flex-wrap items-end gap-3" role="search" @submit.prevent="applyFilters">
      <div class="min-w-[16rem] flex-1">
        <UiAppInput v-model="action" :label="t('admin.audit.actionLabel')" placeholder="admin.user_suspended" />
      </div>
      <UiAppSelect v-model="targetType" :label="t('admin.audit.targetLabel')" :options="targetOptions" />
      <UiAppButton type="submit" variant="secondary" icon="filter">{{ t('common.filter') }}</UiAppButton>
    </form>

    <p v-if="result" class="text-sm text-muted">
      {{ t('admin.results', { count: formatNumber(result.total, locale as 'fa' | 'en') }) }}
    </p>
    <UiAppEmptyState v-if="!pending && !result?.items.length" icon="list" :title="t('admin.audit.empty')" />

    <div v-else class="overflow-x-auto rounded-xl bg-raised ring-1 ring-subtle-line/70">
      <table class="w-full min-w-[52rem] text-sm">
        <thead class="bg-sunken text-2xs uppercase tracking-wide text-subtle">
          <tr>
            <th class="p-3 text-start font-bold">{{ t('admin.audit.when') }}</th>
            <th class="p-3 text-start font-bold">{{ t('admin.audit.actor') }}</th>
            <th class="p-3 text-start font-bold">{{ t('admin.audit.action') }}</th>
            <th class="p-3 text-start font-bold">{{ t('admin.audit.target') }}</th>
            <th class="p-3 text-start font-bold">{{ t('admin.audit.metadata') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in result?.items" :key="row.id" class="border-t border-subtle-line/60 align-top">
            <td class="whitespace-nowrap p-3 text-xs text-muted">{{ formatDate(row.createdAt) }}</td>
            <td class="p-3 text-xs text-ink">
              {{ row.actor?.displayName || t('admin.audit.systemActor') }}
            </td>
            <td class="p-3">
              <code class="text-xs font-bold text-ink">{{ row.action }}</code>
            </td>
            <td class="p-3 text-xs text-muted">
              <template v-if="row.targetType">
                {{ row.targetType }}
                <span class="block max-w-[12rem] truncate font-mono text-2xs text-subtle" dir="ltr">
                  {{ row.targetId }}
                </span>
              </template>
              <span v-else>—</span>
            </td>
            <td class="p-3">
              <dl v-if="row.metadata" class="flex flex-wrap gap-x-3 gap-y-1 text-2xs">
                <div v-for="(value, key) in row.metadata" :key="key" class="flex gap-1">
                  <dt class="font-mono text-subtle">{{ key }}:</dt>
                  <dd class="font-semibold text-ink">{{ value }}</dd>
                </div>
              </dl>
              <span v-else class="text-xs text-subtle">—</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="result && result.total > result.pageSize" class="flex items-center justify-center gap-3">
      <UiAppButton variant="secondary" size="sm" :disabled="page <= 1" @click="page -= 1">
        {{ t('admin.previous') }}
      </UiAppButton>
      <span class="text-sm text-muted">{{
        t('admin.pageOf', { page: result.page, total: Math.ceil(result.total / result.pageSize) })
      }}</span>
      <UiAppButton
        variant="secondary"
        size="sm"
        :disabled="page >= Math.ceil(result.total / result.pageSize)"
        @click="page += 1"
      >
        {{ t('admin.next') }}
      </UiAppButton>
    </div>
  </div>
</template>
