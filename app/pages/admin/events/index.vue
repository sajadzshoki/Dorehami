<script setup lang="ts">
// Event moderation. Admins may approve, reject, unpublish and cancel; they may
// not edit event content or register on someone's behalf. Every action is audited
// by the API and cancellation notifies confirmed registrants and the organizer.
import type { AdminEventRow, Paged } from '~/types/admin'

const { t, locale } = useI18n()
const requestFetch = useRequestFetch()
const localePath = useLocalePath()
const toast = useAppToast()

definePageMeta({ layout: 'admin' })
useSeoMeta({ title: () => t('meta.admin.events'), robots: 'noindex' })

const status = ref('')
const page = ref(1)
const { data, refresh, pending, error } = await useAsyncData(
  'admin-events',
  () =>
    requestFetch<{ data: Paged<AdminEventRow> }>('/api/v1/admin/events', {
      query: { ...(status.value ? { status: status.value } : {}), page: page.value, pageSize: 20 },
    }),
  { watch: [status, page] },
)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Not found' })
const result = computed(() => data.value?.data)

const statusOptions = computed(() => [
  { value: '', label: t('admin.events.all') },
  { value: 'pending_review', label: t('admin.dashboard.pendingReview') },
  { value: 'published', label: t('admin.dashboard.published') },
  { value: 'draft', label: t('admin.dashboard.draft') },
  { value: 'unpublished', label: t('admin.status.unpublished') },
  { value: 'cancelled', label: t('admin.status.cancelled') },
])

type Mode = 'approve' | 'reject' | 'unpublish' | 'cancel'
const selected = ref<AdminEventRow | null>(null)
const mode = ref<Mode>('approve')
const reason = ref('')
const confirm = ref(false)
const busy = ref(false)
const actionError = ref<string | null>(null)

const dialogOpen = computed({
  get: () => Boolean(selected.value),
  set: (open: boolean) => {
    if (!open) selected.value = null
  },
})
const title = computed(() => {
  const map: Record<Mode, string> = {
    approve: t('admin.events.approveTitle'),
    reject: t('admin.events.rejectTitle'),
    unpublish: t('admin.events.unpublishTitle'),
    cancel: t('admin.events.cancelTitle'),
  }
  return map[mode.value]
})

function open(row: AdminEventRow, next: Mode) {
  selected.value = row
  mode.value = next
  reason.value = ''
  confirm.value = false
  actionError.value = null
}

async function submit() {
  if (!selected.value) return
  busy.value = true
  actionError.value = null
  try {
    if (mode.value === 'approve' || mode.value === 'reject') {
      await $fetch(`/api/v1/admin/events/${selected.value.id}/review`, {
        method: 'POST',
        body: {
          decision: mode.value,
          ...(mode.value === 'reject' ? { reason: reason.value.trim() } : {}),
        },
      })
    } else {
      await $fetch(`/api/v1/admin/events/${selected.value.id}/${mode.value}`, {
        method: 'POST',
        body: { reason: reason.value.trim() || null, confirm: true },
      })
    }
    selected.value = null
    await refresh()
    toast.show(t('admin.events.saved'), { tone: 'success' })
  } catch (caught) {
    const code = (caught as { data?: { error?: { code?: string } } }).data?.error?.code
    actionError.value = t(`admin.errors.${code ?? 'generic'}`)
  } finally {
    busy.value = false
  }
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(locale.value === 'fa' ? 'fa-IR' : 'en-GB', { dateStyle: 'medium' }).format(
    new Date(value),
  )
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-3xl font-black tracking-tight text-ink">{{ t('admin.events.title') }}</h1>
        <p class="mt-1 text-sm text-muted">{{ t('admin.events.lead') }}</p>
      </div>
      <UiAppSelect v-model="status" :label="t('admin.events.filter')" :options="statusOptions" hide-label />
    </header>

    <p v-if="result" class="text-sm text-muted">
      {{ t('admin.results', { count: formatNumber(result.total, locale as 'fa' | 'en') }) }}
    </p>
    <UiAppEmptyState v-if="!pending && !result?.items.length" icon="calendar" :title="t('admin.events.empty')" />

    <div v-else class="overflow-x-auto rounded-xl bg-raised ring-1 ring-subtle-line/70">
      <table class="w-full min-w-[56rem] text-sm">
        <thead class="bg-sunken text-2xs uppercase tracking-wide text-subtle">
          <tr>
            <th class="p-3 text-start font-bold">{{ t('admin.events.columns.event') }}</th>
            <th class="p-3 text-start font-bold">{{ t('admin.events.columns.organizer') }}</th>
            <th class="p-3 text-start font-bold">{{ t('admin.events.columns.status') }}</th>
            <th class="p-3 text-start font-bold">{{ t('admin.events.columns.registrations') }}</th>
            <th class="p-3 text-start font-bold">{{ t('admin.events.columns.updated') }}</th>
            <th class="p-3 text-end font-bold">{{ t('admin.users.columns.actions') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in result?.items" :key="row.id" class="border-t border-subtle-line/60">
            <td class="p-3">
              <NuxtLink :to="localePath(`/events/${row.slug}`)" class="font-bold text-ink hover:text-brand-strong">
                {{ row.title }}
              </NuxtLink>
              <p class="text-xs text-subtle">
                {{ t(`event.format.${row.format}`) }} · {{ row.city || t('admin.events.online') }}
              </p>
            </td>
            <td class="p-3 text-xs text-muted">
              {{ row.organizer.displayName }}
              <span class="block font-mono text-2xs text-subtle" dir="ltr">{{ row.organizer.slug }}</span>
            </td>
            <td class="p-3">
              <span class="rounded-pill bg-sunken px-2 py-1 text-2xs font-bold text-ink">
                {{ t(`admin.status.${row.status}`) }}
              </span>
            </td>
            <td class="p-3 text-xs tabular-nums text-muted">
              {{
                t('admin.events.registrationsValue', { count: row.registeredCount, occurrences: row.occurrenceCount })
              }}
            </td>
            <td class="p-3 text-xs text-muted">{{ formatDate(row.updatedAt) }}</td>
            <td class="p-3">
              <div class="flex flex-wrap justify-end gap-2">
                <template v-if="row.status === 'pending_review'">
                  <UiAppButton size="sm" @click="open(row, 'approve')">{{ t('admin.events.approve') }}</UiAppButton>
                  <UiAppButton size="sm" variant="danger" @click="open(row, 'reject')">
                    {{ t('admin.events.reject') }}
                  </UiAppButton>
                </template>
                <UiAppButton
                  v-if="row.status === 'published'"
                  size="sm"
                  variant="secondary"
                  @click="open(row, 'unpublish')"
                >
                  {{ t('admin.events.unpublish') }}
                </UiAppButton>
                <UiAppButton
                  v-if="row.status !== 'cancelled'"
                  size="sm"
                  variant="secondary"
                  @click="open(row, 'cancel')"
                >
                  {{ t('admin.events.cancel') }}
                </UiAppButton>
              </div>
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

    <UiAppDialog v-model:open="dialogOpen" :title="title" :description="selected?.title">
      <div class="flex flex-col gap-3">
        <UiAppAlert v-if="mode === 'approve'" tone="info" :title="t('admin.events.approveEffects')">
          {{ t('admin.events.approveEffectsBody') }}
        </UiAppAlert>
        <UiAppAlert v-else-if="mode === 'cancel'" tone="danger" :title="t('admin.events.cancelEffects')">
          {{ t('admin.events.cancelEffectsBody') }}
        </UiAppAlert>
        <UiAppAlert v-else-if="mode === 'unpublish'" tone="warning" :title="t('admin.events.unpublishEffects')">
          {{ t('admin.events.unpublishEffectsBody') }}
        </UiAppAlert>
        <UiAppInput
          v-if="mode !== 'approve'"
          v-model="reason"
          :label="t('admin.events.reasonLabel')"
          :required="mode !== 'unpublish'"
        />
        <label v-if="mode === 'cancel' || mode === 'unpublish'" class="flex items-start gap-2 text-sm text-secondary">
          <input v-model="confirm" type="checkbox" class="mt-0.5 size-4 accent-[var(--brand)]" />
          <span>{{ t('admin.confirmUnderstood') }}</span>
        </label>
        <UiAppAlert v-if="actionError" tone="danger" :title="actionError" />
      </div>
      <template #footer>
        <UiAppButton variant="secondary" @click="selected = null">{{ t('common.cancel') }}</UiAppButton>
        <UiAppButton
          :variant="mode === 'reject' || mode === 'cancel' ? 'danger' : 'primary'"
          :disabled="
            busy ||
            ((mode === 'cancel' || mode === 'unpublish') && !confirm) ||
            ((mode === 'reject' || mode === 'cancel') && reason.trim().length < 3)
          "
          :loading="busy"
          @click="submit"
        >
          {{ title }}
        </UiAppButton>
      </template>
    </UiAppDialog>
  </div>
</template>
