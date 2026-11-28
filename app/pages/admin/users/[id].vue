<script setup lang="ts">
// One user's administrative record. The page explains suspension consequences and
// links to the organizer queue only when the account really has a profile.
import type { AdminUserRow } from '~/types/admin'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const requestFetch = useRequestFetch()
const toast = useAppToast()
const id = route.params.id as string

definePageMeta({ layout: 'admin' })
useSeoMeta({ title: () => t('meta.admin.user'), robots: 'noindex' })

const { data, refresh, error } = await useAsyncData(`admin-user-${id}`, () =>
  requestFetch<{ data: { user: AdminUserRow } }>(`/api/v1/admin/users/${id}`),
)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Not found' })
const user = computed(() => data.value?.data.user)

const open = ref(false)
const kind = ref<'suspend' | 'restore'>('suspend')
const reason = ref('')
const confirm = ref(false)
const busy = ref(false)
const actionError = ref<string | null>(null)

function start(next: 'suspend' | 'restore') {
  kind.value = next
  reason.value = ''
  confirm.value = false
  actionError.value = null
  open.value = true
}

async function submit() {
  if (!user.value) return
  busy.value = true
  actionError.value = null
  try {
    await $fetch(`/api/v1/admin/users/${user.value.id}/${kind.value === 'suspend' ? 'suspend' : 'restore'}`, {
      method: 'POST',
      body: kind.value === 'suspend' ? { reason: reason.value.trim(), confirm: true } : { confirm: true },
    })
    open.value = false
    await refresh()
    toast.show(t(`admin.users.${kind.value === 'suspend' ? 'suspendedToast' : 'restoredToast'}`), {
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
  return new Intl.DateTimeFormat(locale.value === 'fa' ? 'fa-IR' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}
</script>

<template>
  <div v-if="user" class="flex flex-col gap-5">
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <NuxtLink :to="localePath('/admin/users')" class="text-sm font-semibold text-brand-strong hover:underline">
          {{ t('admin.users.back') }}
        </NuxtLink>
        <h1 class="mt-1 text-3xl font-black tracking-tight text-ink">
          {{ user.displayName || t('admin.users.unnamed') }}
        </h1>
        <p class="text-sm text-muted" dir="ltr">{{ user.phoneMasked || '—' }}</p>
      </div>
      <div class="flex gap-2">
        <UiAppButton v-if="user.status === 'suspended'" variant="secondary" @click="start('restore')">
          {{ t('admin.users.restore') }}
        </UiAppButton>
        <UiAppButton v-else-if="!user.isPlatformAdmin" variant="danger" @click="start('suspend')">
          {{ t('admin.users.suspend') }}
        </UiAppButton>
      </div>
    </header>

    <dl class="grid gap-3 rounded-xl bg-raised p-5 ring-1 ring-subtle-line/70 sm:grid-cols-2">
      <div>
        <dt class="text-xs font-semibold text-subtle">{{ t('admin.users.columns.status') }}</dt>
        <dd class="mt-1 font-bold text-ink">{{ t(`admin.status.${user.status}`) }}</dd>
      </div>
      <div>
        <dt class="text-xs font-semibold text-subtle">{{ t('admin.users.columns.joined') }}</dt>
        <dd class="mt-1 text-ink">{{ formatDate(user.createdAt) }}</dd>
      </div>
      <div>
        <dt class="text-xs font-semibold text-subtle">{{ t('admin.users.lastLogin') }}</dt>
        <dd class="mt-1 text-ink">{{ formatDate(user.lastLoginAt) }}</dd>
      </div>
      <div>
        <dt class="text-xs font-semibold text-subtle">{{ t('admin.users.columns.activity') }}</dt>
        <dd class="mt-1 text-ink">
          {{ t('admin.users.activityValue', { events: user.eventCount, registrations: user.registrationCount }) }}
        </dd>
      </div>
    </dl>

    <UiAppAlert v-if="user.suspendedReason" tone="danger" :title="t('admin.users.suspensionRecord')">
      {{ user.suspendedReason }} · {{ formatDate(user.suspendedAt) }}
    </UiAppAlert>

    <section v-if="user.organizer" class="rounded-xl bg-raised p-5 ring-1 ring-subtle-line/70">
      <h2 class="text-lg font-extrabold text-ink">{{ t('admin.users.organizerRecord') }}</h2>
      <dl class="mt-3 grid gap-3 sm:grid-cols-3">
        <div>
          <dt class="text-xs font-semibold text-subtle">{{ t('admin.organizers.slug') }}</dt>
          <dd class="mt-1 font-mono text-sm text-ink" dir="ltr">{{ user.organizer.slug }}</dd>
        </div>
        <div>
          <dt class="text-xs font-semibold text-subtle">{{ t('admin.organizers.trust') }}</dt>
          <dd class="mt-1 text-ink">{{ t(`admin.trust.${user.organizer.trustLevel}`) }}</dd>
        </div>
        <div>
          <dt class="text-xs font-semibold text-subtle">{{ t('admin.organizers.verification') }}</dt>
          <dd class="mt-1 text-ink">{{ t(`admin.verification.${user.organizer.verificationStatus}`) }}</dd>
        </div>
      </dl>
      <UiAppButton class="mt-4" variant="secondary" :to="localePath('/admin/organizers')">
        {{ t('admin.users.openOrganizerQueue') }}
      </UiAppButton>
    </section>

    <UiAppDialog
      v-model:open="open"
      :title="kind === 'suspend' ? t('admin.users.suspendTitle') : t('admin.users.restoreTitle')"
      :description="user.displayName"
    >
      <div class="flex flex-col gap-3">
        <UiAppAlert v-if="kind === 'suspend'" tone="warning" :title="t('admin.users.suspendEffects')">
          {{ t('admin.users.suspendEffectsBody') }}
        </UiAppAlert>
        <UiAppAlert v-else tone="info" :title="t('admin.users.restoreEffects')">
          {{ t('admin.users.restoreEffectsBody') }}
        </UiAppAlert>
        <UiAppInput v-if="kind === 'suspend'" v-model="reason" :label="t('admin.users.reasonLabel')" required />
        <label class="flex items-start gap-2 text-sm text-secondary">
          <input v-model="confirm" type="checkbox" class="mt-0.5 size-4 accent-[var(--brand)]" />
          <span>{{ t('admin.confirmUnderstood') }}</span>
        </label>
        <UiAppAlert v-if="actionError" tone="danger" :title="actionError" />
      </div>
      <template #footer>
        <UiAppButton variant="secondary" @click="open = false">{{ t('common.cancel') }}</UiAppButton>
        <UiAppButton
          :variant="kind === 'suspend' ? 'danger' : 'primary'"
          :disabled="busy || !confirm || (kind === 'suspend' && reason.trim().length < 3)"
          :loading="busy"
          @click="submit"
        >
          {{ kind === 'suspend' ? t('admin.users.suspend') : t('admin.users.restore') }}
        </UiAppButton>
      </template>
    </UiAppDialog>
  </div>
</template>
