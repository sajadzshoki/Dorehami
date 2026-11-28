<script setup lang="ts">
// Organizer review: verification, publication trust and capability suspension.
// Suspension here never touches the account and never cancels existing events.
import type { AdminOrganizerRow, Paged } from '~/types/admin'

const { t, locale } = useI18n()
const requestFetch = useRequestFetch()
const toast = useAppToast()

definePageMeta({ layout: 'admin' })
useSeoMeta({ title: () => t('meta.admin.organizers'), robots: 'noindex' })

const status = ref('')
const page = ref(1)
const { data, refresh, pending, error } = await useAsyncData(
  'admin-organizers',
  () =>
    requestFetch<{ data: Paged<AdminOrganizerRow> }>('/api/v1/admin/organizers', {
      query: { ...(status.value ? { status: status.value } : {}), page: page.value, pageSize: 20 },
    }),
  { watch: [status, page] },
)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Not found' })
const result = computed(() => data.value?.data)

const statusOptions = computed(() => [
  { value: '', label: t('admin.organizers.all') },
  { value: 'pending', label: t('admin.verification.pending') },
  { value: 'unverified', label: t('admin.verification.unverified') },
  { value: 'verified', label: t('admin.verification.verified') },
  { value: 'rejected', label: t('admin.verification.rejected') },
  { value: 'suspended', label: t('admin.status.suspended') },
])

type Mode = 'verify' | 'reject' | 'suspend' | 'restore'
const selected = ref<AdminOrganizerRow | null>(null)
const mode = ref<Mode>('verify')
const note = ref('')
const reason = ref('')
const confirm = ref(false)
const busy = ref(false)
const actionError = ref<string | null>(null)

function open(row: AdminOrganizerRow, next: Mode) {
  selected.value = row
  mode.value = next
  note.value = ''
  reason.value = ''
  confirm.value = false
  actionError.value = null
}

const dialogOpen = computed({
  get: () => Boolean(selected.value),
  set: (open: boolean) => {
    if (!open) selected.value = null
  },
})

const dialogTitle = computed(() => {
  const map: Record<Mode, string> = {
    verify: t('admin.organizers.verifyTitle'),
    reject: t('admin.organizers.rejectTitle'),
    suspend: t('admin.organizers.suspendTitle'),
    restore: t('admin.organizers.restoreTitle'),
  }
  return map[mode.value]
})

async function submit() {
  if (!selected.value) return
  busy.value = true
  actionError.value = null
  try {
    const base = `/api/v1/admin/organizers/${selected.value.userId}`
    if (mode.value === 'verify' || mode.value === 'reject') {
      await $fetch(`${base}/verification`, {
        method: 'POST',
        body: { decision: mode.value === 'verify' ? 'verify' : 'reject', note: note.value.trim() || null },
      })
    } else if (mode.value === 'suspend') {
      await $fetch(`${base}/suspend`, { method: 'POST', body: { reason: reason.value.trim(), confirm: true } })
    } else {
      await $fetch(`${base}/restore`, { method: 'POST', body: { confirm: true } })
    }
    selected.value = null
    await refresh()
    toast.show(t('admin.organizers.saved'), { tone: 'success' })
  } catch (caught) {
    const code = (caught as { data?: { error?: { code?: string } } }).data?.error?.code
    actionError.value = t(`admin.errors.${code ?? 'generic'}`)
  } finally {
    busy.value = false
  }
}

async function toggleTrust(row: AdminOrganizerRow) {
  const next = row.trustLevel === 'new' ? 'established' : 'new'
  if (!window.confirm(t('admin.organizers.trustConfirm', { level: t(`admin.trust.${next}`) }))) return
  try {
    await $fetch(`/api/v1/admin/organizers/${row.userId}/trust`, {
      method: 'POST',
      body: { trustLevel: next },
    })
    await refresh()
    toast.show(t('admin.organizers.saved'), { tone: 'success' })
  } catch {
    toast.show(t('admin.errors.generic'), { tone: 'danger' })
  }
}

function formatDate(value: string | null) {
  if (!value) return '—'
  return new Intl.DateTimeFormat(locale.value === 'fa' ? 'fa-IR' : 'en-GB', { dateStyle: 'medium' }).format(
    new Date(value),
  )
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-3xl font-black tracking-tight text-ink">{{ t('admin.organizers.title') }}</h1>
        <p class="mt-1 text-sm text-muted">{{ t('admin.organizers.lead') }}</p>
      </div>
      <UiAppSelect v-model="status" :label="t('admin.organizers.filter')" :options="statusOptions" hide-label />
    </header>

    <p v-if="result" class="text-sm text-muted">
      {{ t('admin.results', { count: formatNumber(result.total, locale as 'fa' | 'en') }) }}
    </p>
    <UiAppEmptyState v-if="!pending && !result?.items.length" icon="communities" :title="t('admin.organizers.empty')" />

    <ul v-else class="flex flex-col gap-3">
      <li v-for="row in result?.items" :key="row.userId" class="rounded-xl bg-raised p-5 ring-1 ring-subtle-line/70">
        <div class="flex flex-wrap items-start gap-x-4 gap-y-2">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="text-lg font-extrabold text-ink">{{ row.displayName }}</h2>
              <span class="rounded-pill bg-sunken px-2 py-0.5 font-mono text-2xs text-muted" dir="ltr">{{
                row.slug
              }}</span>
              <span
                class="rounded-pill px-2 py-0.5 text-2xs font-bold"
                :class="
                  row.verificationStatus === 'verified'
                    ? 'bg-success-soft text-success'
                    : row.verificationStatus === 'pending'
                      ? 'bg-warning-soft text-warning'
                      : 'bg-sunken text-muted'
                "
              >
                {{ t(`admin.verification.${row.verificationStatus}`) }}
              </span>
              <span v-if="row.suspended" class="rounded-pill bg-danger-soft px-2 py-0.5 text-2xs font-bold text-danger">
                {{ t('admin.status.suspended') }}
              </span>
            </div>
            <p v-if="row.bio" class="mt-1 line-clamp-2 text-sm text-muted">{{ row.bio }}</p>
            <p class="mt-1 text-xs text-subtle">
              {{ t('admin.organizers.meta', { events: row.eventCount, date: formatDate(row.createdAt) }) }}
            </p>
            <p v-if="row.verificationNote" class="mt-1 text-xs text-muted">
              {{ t('admin.organizers.noteValue', { note: row.verificationNote }) }}
            </p>
          </div>
          <div class="flex flex-wrap gap-2">
            <UiAppButton v-if="row.verificationStatus !== 'verified'" size="sm" @click="open(row, 'verify')">
              {{ t('admin.organizers.verify') }}
            </UiAppButton>
            <UiAppButton
              v-if="row.verificationStatus === 'pending' || row.verificationStatus === 'verified'"
              size="sm"
              variant="secondary"
              @click="open(row, 'reject')"
            >
              {{ t('admin.organizers.reject') }}
            </UiAppButton>
            <UiAppButton size="sm" variant="secondary" @click="toggleTrust(row)">
              {{ row.trustLevel === 'new' ? t('admin.organizers.promote') : t('admin.organizers.demote') }}
            </UiAppButton>
            <UiAppButton v-if="row.suspended" size="sm" variant="secondary" @click="open(row, 'restore')">
              {{ t('admin.organizers.restore') }}
            </UiAppButton>
            <UiAppButton v-else size="sm" variant="danger" @click="open(row, 'suspend')">
              {{ t('admin.organizers.suspend') }}
            </UiAppButton>
          </div>
        </div>
      </li>
    </ul>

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

    <UiAppDialog v-model:open="dialogOpen" :title="dialogTitle" :description="selected?.displayName">
      <div class="flex flex-col gap-3">
        <UiAppAlert v-if="mode === 'suspend'" tone="warning" :title="t('admin.organizers.suspendEffects')">
          {{ t('admin.organizers.suspendEffectsBody') }}
        </UiAppAlert>
        <UiAppAlert v-else-if="mode === 'restore'" tone="info" :title="t('admin.organizers.restoreEffects')">
          {{ t('admin.organizers.restoreEffectsBody') }}
        </UiAppAlert>
        <UiAppInput
          v-if="mode === 'verify' || mode === 'reject'"
          v-model="note"
          :label="t('admin.organizers.noteLabel')"
          :hint="t('admin.organizers.noteHint')"
        />
        <UiAppInput v-if="mode === 'suspend'" v-model="reason" :label="t('admin.users.reasonLabel')" required />
        <label v-if="mode === 'suspend' || mode === 'restore'" class="flex items-start gap-2 text-sm text-secondary">
          <input v-model="confirm" type="checkbox" class="mt-0.5 size-4 accent-[var(--brand)]" />
          <span>{{ t('admin.confirmUnderstood') }}</span>
        </label>
        <UiAppAlert v-if="actionError" tone="danger" :title="actionError" />
      </div>
      <template #footer>
        <UiAppButton variant="secondary" @click="selected = null">{{ t('common.cancel') }}</UiAppButton>
        <UiAppButton
          :variant="mode === 'suspend' || mode === 'reject' ? 'danger' : 'primary'"
          :disabled="
            busy ||
            ((mode === 'suspend' || mode === 'restore') &&
              (!confirm || (mode === 'suspend' && reason.trim().length < 3)))
          "
          :loading="busy"
          @click="submit"
        >
          {{ dialogTitle }}
        </UiAppButton>
      </template>
    </UiAppDialog>
  </div>
</template>
