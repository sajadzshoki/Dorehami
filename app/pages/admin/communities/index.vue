<script setup lang="ts">
// Community review and suspension. Suspending hides a community from discovery
// and public pages; it does not delete its posts or memberships.
import type { AdminCommunityRow, Paged } from '~/types/admin'

const { t, locale } = useI18n()
const requestFetch = useRequestFetch()
const localePath = useLocalePath()
const toast = useAppToast()

definePageMeta({ layout: 'admin' })
useSeoMeta({ title: () => t('meta.admin.communities'), robots: 'noindex' })

const status = ref('')
const page = ref(1)
const { data, refresh, pending, error } = await useAsyncData(
  'admin-communities',
  () =>
    requestFetch<{ data: Paged<AdminCommunityRow> }>('/api/v1/admin/communities', {
      query: { ...(status.value ? { status: status.value } : {}), page: page.value, pageSize: 20 },
    }),
  { watch: [status, page] },
)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Not found' })
const result = computed(() => data.value?.data)

const statusOptions = computed(() => [
  { value: '', label: t('admin.communities.all') },
  { value: 'pending_review', label: t('admin.dashboard.pendingReview') },
  { value: 'published', label: t('admin.dashboard.published') },
  { value: 'suspended', label: t('admin.status.suspended') },
  { value: 'draft', label: t('admin.dashboard.draft') },
])

type Mode = 'approve' | 'reject' | 'suspend' | 'restore'
const selected = ref<AdminCommunityRow | null>(null)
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
    approve: t('admin.communities.approveTitle'),
    reject: t('admin.communities.rejectTitle'),
    suspend: t('admin.communities.suspendTitle'),
    restore: t('admin.communities.restoreTitle'),
  }
  return map[mode.value]
})

function open(row: AdminCommunityRow, next: Mode) {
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
      await $fetch(`/api/v1/admin/communities/${selected.value.id}/review`, {
        method: 'POST',
        body: {
          decision: mode.value,
          ...(mode.value === 'reject' ? { reason: reason.value.trim() } : {}),
        },
      })
    } else {
      await $fetch(`/api/v1/admin/communities/${selected.value.id}/status`, {
        method: 'POST',
        body: {
          action: mode.value,
          reason: reason.value.trim() || null,
          confirm: true,
        },
      })
    }
    selected.value = null
    await refresh()
    toast.show(t('admin.communities.saved'), { tone: 'success' })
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
        <h1 class="text-3xl font-black tracking-tight text-ink">{{ t('admin.communities.title') }}</h1>
        <p class="mt-1 text-sm text-muted">{{ t('admin.communities.lead') }}</p>
      </div>
      <UiAppSelect v-model="status" :label="t('admin.communities.filter')" :options="statusOptions" hide-label />
    </header>

    <p v-if="result" class="text-sm text-muted">
      {{ t('admin.results', { count: formatNumber(result.total, locale as 'fa' | 'en') }) }}
    </p>
    <UiAppEmptyState v-if="!pending && !result?.items.length" icon="community" :title="t('admin.communities.empty')" />

    <div v-else class="overflow-x-auto rounded-xl bg-raised ring-1 ring-subtle-line/70">
      <table class="w-full min-w-[52rem] text-sm">
        <thead class="bg-sunken text-2xs uppercase tracking-wide text-subtle">
          <tr>
            <th class="p-3 text-start font-bold">{{ t('admin.communities.columns.community') }}</th>
            <th class="p-3 text-start font-bold">{{ t('admin.communities.columns.founder') }}</th>
            <th class="p-3 text-start font-bold">{{ t('admin.users.columns.status') }}</th>
            <th class="p-3 text-start font-bold">{{ t('admin.communities.columns.size') }}</th>
            <th class="p-3 text-start font-bold">{{ t('admin.users.columns.joined') }}</th>
            <th class="p-3 text-end font-bold">{{ t('admin.users.columns.actions') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in result?.items" :key="row.id" class="border-t border-subtle-line/60">
            <td class="p-3">
              <NuxtLink :to="localePath(`/communities/${row.slug}`)" class="font-bold text-ink hover:text-brand-strong">
                {{ row.name }}
              </NuxtLink>
              <p class="font-mono text-2xs text-subtle" dir="ltr">{{ row.slug }}</p>
            </td>
            <td class="p-3 text-xs text-muted">{{ row.founder.displayName }}</td>
            <td class="p-3">
              <span class="rounded-pill bg-sunken px-2 py-1 text-2xs font-bold text-ink">
                {{ t(`admin.status.${row.status}`) }}
              </span>
            </td>
            <td class="p-3 text-xs tabular-nums text-muted">
              {{ t('admin.communities.sizeValue', { members: row.memberCount, posts: row.postCount }) }}
            </td>
            <td class="p-3 text-xs text-muted">{{ formatDate(row.createdAt) }}</td>
            <td class="p-3">
              <div class="flex flex-wrap justify-end gap-2">
                <template v-if="row.status === 'pending_review'">
                  <UiAppButton size="sm" @click="open(row, 'approve')">
                    {{ t('admin.communities.approve') }}
                  </UiAppButton>
                  <UiAppButton size="sm" variant="danger" @click="open(row, 'reject')">
                    {{ t('admin.communities.reject') }}
                  </UiAppButton>
                </template>
                <UiAppButton
                  v-if="row.status === 'published'"
                  size="sm"
                  variant="secondary"
                  @click="open(row, 'suspend')"
                >
                  {{ t('admin.communities.suspend') }}
                </UiAppButton>
                <UiAppButton
                  v-if="row.status === 'suspended'"
                  size="sm"
                  variant="secondary"
                  @click="open(row, 'restore')"
                >
                  {{ t('admin.communities.restore') }}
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

    <UiAppDialog v-model:open="dialogOpen" :title="title" :description="selected?.name">
      <div class="flex flex-col gap-3">
        <UiAppAlert v-if="mode === 'suspend'" tone="warning" :title="t('admin.communities.suspendEffects')">
          {{ t('admin.communities.suspendEffectsBody') }}
        </UiAppAlert>
        <UiAppAlert v-else-if="mode === 'approve'" tone="info" :title="t('admin.communities.approveEffects')">
          {{ t('admin.communities.approveEffectsBody') }}
        </UiAppAlert>
        <UiAppInput
          v-if="mode !== 'approve' && mode !== 'restore'"
          v-model="reason"
          :label="t('admin.communities.reasonLabel')"
        />
        <label v-if="mode === 'suspend' || mode === 'restore'" class="flex items-start gap-2 text-sm text-secondary">
          <input v-model="confirm" type="checkbox" class="mt-0.5 size-4 accent-[var(--brand)]" />
          <span>{{ t('admin.confirmUnderstood') }}</span>
        </label>
        <UiAppAlert v-if="actionError" tone="danger" :title="actionError" />
      </div>
      <template #footer>
        <UiAppButton variant="secondary" @click="selected = null">{{ t('common.cancel') }}</UiAppButton>
        <UiAppButton
          :variant="mode === 'reject' || mode === 'suspend' ? 'danger' : 'primary'"
          :disabled="busy || ((mode === 'suspend' || mode === 'restore') && !confirm)"
          :loading="busy"
          @click="submit"
        >
          {{ title }}
        </UiAppButton>
      </template>
    </UiAppDialog>
  </div>
</template>
