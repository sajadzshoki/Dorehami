<script setup lang="ts">
// User management. Suspension and restoration are deliberate: the dialog shows
// what will happen (sessions end, future registrations cancel) and requires a
// written reason before the request is sent.
import type { AdminUserRow, Paged } from '~/types/admin'

const { t, locale } = useI18n()
const requestFetch = useRequestFetch()
const localePath = useLocalePath()
const toast = useAppToast()

definePageMeta({ layout: 'admin' })
useSeoMeta({ title: () => t('meta.admin.users'), robots: 'noindex' })

const query = ref('')
const status = ref('')
const role = ref('')
const page = ref(1)
const pageSize = 20

const dialogOpen = computed({
  get: () => Boolean(selected.value),
  set: (open: boolean) => {
    if (!open) selected.value = null
  },
})

function applyFilters() {
  page.value = 1
  refresh()
}

const { data, refresh, pending, error } = await useAsyncData(
  'admin-users',
  () =>
    requestFetch<{ data: Paged<AdminUserRow> }>('/api/v1/admin/users', {
      query: {
        ...(query.value ? { q: query.value } : {}),
        ...(status.value ? { status: status.value } : {}),
        ...(role.value ? { role: role.value } : {}),
        page: page.value,
        pageSize,
      },
    }),
  { watch: [status, role, page] },
)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Not found' })
const result = computed(() => data.value?.data)

const statusOptions = computed(() => [
  { value: '', label: t('admin.users.allStatuses') },
  { value: 'active', label: t('admin.status.active') },
  { value: 'suspended', label: t('admin.status.suspended') },
  { value: 'deactivated', label: t('admin.status.deactivated') },
])
const roleOptions = computed(() => [
  { value: '', label: t('admin.users.allRoles') },
  { value: 'organizer', label: t('admin.users.organizer') },
  { value: 'admin', label: t('admin.users.admin') },
])

const selected = ref<AdminUserRow | null>(null)
const action = ref<'suspend' | 'restore'>('suspend')
const reason = ref('')
const confirm = ref(false)
const busy = ref(false)
const actionError = ref<string | null>(null)

function openAction(user: AdminUserRow, kind: 'suspend' | 'restore') {
  selected.value = user
  action.value = kind
  reason.value = ''
  confirm.value = false
  actionError.value = null
}

async function submitAction() {
  if (!selected.value) return
  busy.value = true
  actionError.value = null
  try {
    const path =
      action.value === 'suspend'
        ? `/api/v1/admin/users/${selected.value.id}/suspend`
        : `/api/v1/admin/users/${selected.value.id}/restore`
    await $fetch(path, {
      method: 'POST',
      body: action.value === 'suspend' ? { reason: reason.value.trim(), confirm: true } : { confirm: true },
    })
    selected.value = null
    await refresh()
    toast.show(t(action.value === 'suspend' ? 'admin.users.suspendedToast' : 'admin.users.restoredToast'), {
      tone: 'success',
    })
  } catch (caught) {
    const code = (caught as { data?: { error?: { code?: string } } }).data?.error?.code
    actionError.value = t(`admin.errors.${code ?? 'generic'}`)
  } finally {
    busy.value = false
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
    <header>
      <h1 class="text-3xl font-black tracking-tight text-ink">{{ t('admin.users.title') }}</h1>
      <p class="mt-1 text-sm text-muted">{{ t('admin.users.lead') }}</p>
    </header>

    <form class="flex flex-wrap items-end gap-3" role="search" @submit.prevent="applyFilters">
      <div class="min-w-[15rem] flex-1">
        <UiAppInput v-model="query" :label="t('admin.users.searchLabel')" type="search" clearable />
      </div>
      <UiAppSelect v-model="status" :label="t('admin.users.statusLabel')" :options="statusOptions" />
      <UiAppSelect v-model="role" :label="t('admin.users.roleLabel')" :options="roleOptions" />
      <UiAppButton type="submit" variant="secondary" icon="search">{{ t('common.search') }}</UiAppButton>
    </form>

    <p v-if="result" class="text-sm text-muted">
      {{ t('admin.results', { count: formatNumber(result.total, locale as 'fa' | 'en') }) }}
    </p>

    <UiAppEmptyState v-if="!pending && !result?.items.length" icon="user" :title="t('admin.users.empty')" />

    <div v-else class="overflow-x-auto rounded-xl bg-raised ring-1 ring-subtle-line/70">
      <table class="w-full min-w-[52rem] text-start text-sm">
        <thead class="bg-sunken text-2xs uppercase tracking-wide text-subtle">
          <tr>
            <th class="p-3 text-start font-bold">{{ t('admin.users.columns.user') }}</th>
            <th class="p-3 text-start font-bold">{{ t('admin.users.columns.status') }}</th>
            <th class="p-3 text-start font-bold">{{ t('admin.users.columns.organizer') }}</th>
            <th class="p-3 text-start font-bold">{{ t('admin.users.columns.activity') }}</th>
            <th class="p-3 text-start font-bold">{{ t('admin.users.columns.joined') }}</th>
            <th class="p-3 text-end font-bold">{{ t('admin.users.columns.actions') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="user in result?.items" :key="user.id" class="border-t border-subtle-line/60">
            <td class="p-3">
              <NuxtLink :to="localePath(`/admin/users/${user.id}`)" class="font-bold text-ink hover:text-brand-strong">
                {{ user.displayName || t('admin.users.unnamed') }}
              </NuxtLink>
              <p class="text-xs text-subtle" dir="ltr">{{ user.phoneMasked || '—' }}</p>
              <span v-if="user.isPlatformAdmin" class="text-2xs font-bold text-brand-strong">
                {{ t('admin.users.admin') }}
              </span>
            </td>
            <td class="p-3">
              <span
                class="rounded-pill px-2 py-1 text-2xs font-bold"
                :class="
                  user.status === 'active'
                    ? 'bg-success-soft text-success'
                    : user.status === 'suspended'
                      ? 'bg-danger-soft text-danger'
                      : 'bg-sunken text-muted'
                "
              >
                {{ t(`admin.status.${user.status}`) }}
              </span>
              <p v-if="user.suspendedReason" class="mt-1 max-w-[18rem] truncate text-xs text-subtle">
                {{ user.suspendedReason }}
              </p>
            </td>
            <td class="p-3">
              <template v-if="user.organizer">
                <p class="font-semibold text-ink" dir="ltr">{{ user.organizer.slug }}</p>
                <p class="text-xs text-muted">
                  {{ t(`admin.trust.${user.organizer.trustLevel}`) }} ·
                  {{ t(`admin.verification.${user.organizer.verificationStatus}`) }}
                </p>
              </template>
              <span v-else class="text-subtle">—</span>
            </td>
            <td class="p-3 text-xs text-muted">
              {{ t('admin.users.activityValue', { events: user.eventCount, registrations: user.registrationCount }) }}
            </td>
            <td class="p-3 text-xs text-muted">{{ formatDate(user.createdAt) }}</td>
            <td class="p-3 text-end">
              <UiAppButton
                v-if="user.status === 'suspended'"
                size="sm"
                variant="secondary"
                @click="openAction(user, 'restore')"
              >
                {{ t('admin.users.restore') }}
              </UiAppButton>
              <UiAppButton
                v-else-if="!user.isPlatformAdmin"
                size="sm"
                variant="secondary"
                @click="openAction(user, 'suspend')"
              >
                {{ t('admin.users.suspend') }}
              </UiAppButton>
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

    <UiAppDialog
      v-model:open="dialogOpen"
      :title="action === 'suspend' ? t('admin.users.suspendTitle') : t('admin.users.restoreTitle')"
      :description="selected?.displayName || selected?.phoneMasked || ''"
    >
      <div v-if="selected" class="flex flex-col gap-3">
        <UiAppAlert v-if="action === 'suspend'" tone="warning" :title="t('admin.users.suspendEffects')">
          {{ t('admin.users.suspendEffectsBody') }}
        </UiAppAlert>
        <UiAppAlert v-else tone="info" :title="t('admin.users.restoreEffects')">
          {{ t('admin.users.restoreEffectsBody') }}
        </UiAppAlert>
        <UiAppInput v-if="action === 'suspend'" v-model="reason" :label="t('admin.users.reasonLabel')" required />
        <label class="flex items-start gap-2 text-sm text-secondary">
          <input v-model="confirm" type="checkbox" class="mt-0.5 size-4 accent-[var(--brand)]" />
          <span>{{ t('admin.confirmUnderstood') }}</span>
        </label>
        <UiAppAlert v-if="actionError" tone="danger" :title="actionError" />
      </div>
      <template #footer>
        <UiAppButton variant="secondary" @click="selected = null">{{ t('common.cancel') }}</UiAppButton>
        <UiAppButton
          variant="primary"
          :disabled="busy || !confirm || (action === 'suspend' && reason.trim().length < 3)"
          :loading="busy"
          @click="submitAction"
        >
          {{ action === 'suspend' ? t('admin.users.suspend') : t('admin.users.restore') }}
        </UiAppButton>
      </template>
    </UiAppDialog>
  </div>
</template>
