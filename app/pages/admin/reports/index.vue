<script setup lang="ts">
// Moderation queue. Report targets show a short preview, never private message
// bodies. Post and comment reports can be hidden or restored here; other target
// types link to the page that owns the resource-scoped action.
import type { AdminReportRow, Paged } from '~/types/admin'

const { t, locale } = useI18n()
const requestFetch = useRequestFetch()
const localePath = useLocalePath()
const toast = useAppToast()

definePageMeta({ layout: 'admin' })
useSeoMeta({ title: () => t('meta.admin.reports'), robots: 'noindex' })

const status = ref('open')
const page = ref(1)
const PAGE_SIZE = 50
const { data, refresh, pending, error } = await useAsyncData(
  'admin-reports',
  () =>
    requestFetch<{ data: Paged<AdminReportRow> }>('/api/v1/admin/reports', {
      query: { ...(status.value ? { status: status.value } : {}), page: page.value },
    }),
  { watch: [status, page] },
)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Not found' })
const result = computed(() => data.value?.data)

const statusOptions = computed(() => [
  { value: '', label: t('admin.reports.all') },
  { value: 'open', label: t('admin.reports.open') },
  { value: 'under_review', label: t('admin.reports.underReview') },
  { value: 'resolved_action_taken', label: t('admin.reports.resolvedAction') },
  { value: 'resolved_no_action', label: t('admin.reports.resolvedNoAction') },
])

const selected = ref<AdminReportRow | null>(null)
const decision = ref<'resolved_action_taken' | 'resolved_no_action'>('resolved_action_taken')
const note = ref('')
const busy = ref(false)
const actionError = ref<string | null>(null)
const dialogOpen = computed({
  get: () => Boolean(selected.value),
  set: (open: boolean) => {
    if (!open) selected.value = null
  },
})

function open(row: AdminReportRow) {
  selected.value = row
  decision.value = 'resolved_action_taken'
  note.value = ''
  actionError.value = null
}

async function resolve() {
  if (!selected.value) return
  busy.value = true
  actionError.value = null
  try {
    await $fetch(`/api/v1/admin/reports/${selected.value.id}/resolve`, {
      method: 'POST',
      body: { status: decision.value, note: note.value.trim() || null },
    })
    selected.value = null
    await refresh()
    toast.show(t('admin.reports.saved'), { tone: 'success' })
  } catch (caught) {
    const code = (caught as { data?: { error?: { code?: string } } }).data?.error?.code
    actionError.value = t(`admin.errors.${code ?? 'generic'}`)
  } finally {
    busy.value = false
  }
}

async function moderate(row: AdminReportRow, action: 'hide' | 'restore') {
  if (row.targetType !== 'post' && row.targetType !== 'comment') return
  busy.value = true
  try {
    await $fetch(`/api/v1/admin/content/${row.targetType}/${row.targetId}/moderate`, {
      method: 'POST',
      body: { action, reason: t('admin.reports.moderationReason') },
    })
    await refresh()
    toast.show(t('admin.reports.moderated'), { tone: 'success' })
  } catch {
    toast.show(t('admin.errors.generic'), { tone: 'danger' })
  } finally {
    busy.value = false
  }
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(locale.value === 'fa' ? 'fa-IR' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-3xl font-black tracking-tight text-ink">{{ t('admin.reports.title') }}</h1>
        <p class="mt-1 text-sm text-muted">{{ t('admin.reports.lead') }}</p>
      </div>
      <UiAppSelect v-model="status" :label="t('admin.reports.filter')" :options="statusOptions" hide-label />
    </header>

    <p v-if="result" class="text-sm text-muted">
      {{ t('admin.results', { count: formatNumber(result.total, locale as 'fa' | 'en') }) }}
    </p>
    <UiAppEmptyState v-if="!pending && !result?.items.length" icon="alert" :title="t('admin.reports.empty')" />

    <ul v-else class="flex flex-col gap-3">
      <li v-for="row in result?.items" :key="row.id" class="rounded-xl bg-raised p-5 ring-1 ring-subtle-line/70">
        <div class="flex flex-wrap items-start gap-x-4 gap-y-2">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="rounded-pill bg-sunken px-2 py-0.5 text-2xs font-bold text-ink">
                {{ t(`admin.reports.target.${row.targetType}`) }}
              </span>
              <span class="rounded-pill bg-warning-soft px-2 py-0.5 text-2xs font-bold text-warning">
                {{ t(`admin.reports.reason.${row.reason}`) }}
              </span>
              <span class="text-2xs text-subtle">{{ formatDate(row.createdAt) }}</span>
            </div>
            <p v-if="row.target?.label" class="mt-2 font-bold text-ink">{{ row.target.label }}</p>
            <p v-if="row.target?.excerpt" class="mt-1 line-clamp-3 rounded-md bg-sunken p-2 text-sm text-secondary">
              {{ row.target.excerpt }}
            </p>
            <p v-if="row.details" class="mt-1 text-xs text-muted">{{ row.details }}</p>
            <p class="mt-1 text-xs text-subtle">
              {{ t('admin.reports.reporter', { name: row.reporter?.displayName || t('admin.users.unnamed') }) }}
            </p>
            <NuxtLink
              v-if="row.target?.href"
              :to="localePath(row.target.href)"
              class="mt-1 inline-block text-xs font-bold text-brand-strong hover:underline"
            >
              {{ t('admin.reports.openTarget') }}
            </NuxtLink>
          </div>
          <div class="flex flex-wrap gap-2">
            <template v-if="row.targetType === 'post' || row.targetType === 'comment'">
              <UiAppButton size="sm" variant="danger" :disabled="busy" @click="moderate(row, 'hide')">
                {{ t('admin.reports.hideContent') }}
              </UiAppButton>
              <UiAppButton size="sm" variant="secondary" :disabled="busy" @click="moderate(row, 'restore')">
                {{ t('admin.reports.restoreContent') }}
              </UiAppButton>
            </template>
            <UiAppButton v-if="row.status === 'open' || row.status === 'under_review'" size="sm" @click="open(row)">
              {{ t('admin.reports.resolve') }}
            </UiAppButton>
          </div>
        </div>
      </li>
    </ul>

    <div v-if="result && result.total > PAGE_SIZE" class="flex items-center justify-center gap-3">
      <UiAppButton variant="secondary" size="sm" :disabled="page <= 1" @click="page -= 1">
        {{ t('admin.previous') }}
      </UiAppButton>
      <span class="text-sm text-muted">{{
        t('admin.pageOf', { page, total: Math.ceil(result.total / PAGE_SIZE) })
      }}</span>
      <UiAppButton
        variant="secondary"
        size="sm"
        :disabled="page >= Math.ceil(result.total / PAGE_SIZE)"
        @click="page += 1"
      >
        {{ t('admin.next') }}
      </UiAppButton>
    </div>

    <UiAppDialog
      v-model:open="dialogOpen"
      :title="t('admin.reports.resolveTitle')"
      :description="selected?.target?.label"
    >
      <div class="flex flex-col gap-3">
        <UiAppSelect
          v-model="decision"
          :label="t('admin.reports.decision')"
          :options="[
            { value: 'resolved_action_taken', label: t('admin.reports.resolvedAction') },
            { value: 'resolved_no_action', label: t('admin.reports.resolvedNoAction') },
          ]"
        />
        <UiAppInput v-model="note" :label="t('admin.reports.noteLabel')" :hint="t('admin.reports.noteHint')" />
        <UiAppAlert v-if="actionError" tone="danger" :title="actionError" />
      </div>
      <template #footer>
        <UiAppButton variant="secondary" @click="selected = null">{{ t('common.cancel') }}</UiAppButton>
        <UiAppButton :disabled="busy" :loading="busy" @click="resolve">{{ t('admin.reports.resolve') }}</UiAppButton>
      </template>
    </UiAppDialog>
  </div>
</template>
