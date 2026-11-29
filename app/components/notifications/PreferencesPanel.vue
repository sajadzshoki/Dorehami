<script setup lang="ts">
// Notification preferences: per-type push switches plus this browser's
// subscription. In-app notifications are always generated (they are the durable
// record); only push is optional, so a denied permission never hides history.
const { t } = useI18n()
const localePath = useLocalePath()
const { authenticated } = useSession()
const { show } = useAppToast()
const requestFetch = useRequestFetch()

const { data, pending, refresh } = useAsyncData<NotificationPreference[]>(
  'notification-preferences',
  async () => {
    if (!authenticated.value) return []
    const response = await requestFetch<NotificationPreferencesResponse>('/api/v1/me/notification-preferences')
    return response.data.preferences
  },
  { default: () => [], watch: [authenticated] },
)

const rows = ref<NotificationPreference[]>([])
watch(
  data,
  (value) => {
    rows.value = (value ?? []).map((row) => ({ ...row }))
  },
  { immediate: true },
)
const saving = ref(false)
const allOn = computed(() => rows.value.length > 0 && rows.value.every((row) => row.push))

async function save(preferences: NotificationPreference[]) {
  saving.value = true
  try {
    const response = await $fetch<NotificationPreferencesResponse>('/api/v1/me/notification-preferences', {
      method: 'PUT',
      body: { preferences },
    })
    data.value = response.data.preferences
    rows.value = response.data.preferences.map((row) => ({ ...row }))
  } catch {
    show(t('notifications.preferencesSaveFailed'), { tone: 'danger' })
    await refresh()
  } finally {
    saving.value = false
  }
}

function toggle(row: NotificationPreference) {
  const next = rows.value.map((item) => (item.type === row.type ? { ...item, push: !item.push } : item))
  rows.value = next
  void save(next.filter((item) => item.type === row.type))
}

function toggleAll() {
  const value = !allOn.value
  const next = rows.value.map((row) => ({ ...row, push: value }))
  rows.value = next
  void save(next)
}

const pushConfigured = ref(false)
const pushAvailable = ref(false)
const permission = ref<NotificationPermission>('default')
const subscribed = ref(false)
const pushBusy = ref(false)

onMounted(async () => {
  pushAvailable.value = await pushSupported()
  if (!pushAvailable.value) return
  permission.value = Notification.permission
  try {
    const config = await fetchPushConfig()
    pushConfigured.value = config.enabled && Boolean(config.publicKey)
    const current = await currentPushSubscription()
    subscribed.value = Boolean(current)
  } catch {
    pushConfigured.value = false
  }
})

async function toggleBrowserPush() {
  if (!authenticated.value) return
  pushBusy.value = true
  try {
    if (subscribed.value) {
      await unsubscribeFromPush()
      subscribed.value = false
      show(t('notifications.pushDisconnected'), { tone: 'info' })
      return
    }
    const config = await fetchPushConfig()
    if (!config.enabled || !config.publicKey) {
      show(t('notifications.pushNotConfigured'), { tone: 'danger' })
      return
    }
    const result = await subscribeToPush(config.publicKey)
    permission.value = Notification.permission
    subscribed.value = result === 'granted'
    show(result === 'granted' ? t('notifications.pushConnected') : t('notifications.pushPermissionDenied'), {
      tone: result === 'granted' ? 'success' : 'danger',
    })
  } catch {
    show(t('notifications.pushActionFailed'), { tone: 'danger' })
  } finally {
    pushBusy.value = false
  }
}
</script>

<template>
  <section class="rounded-xl bg-raised p-4 ring-1 ring-subtle-line/70 sm:p-5" aria-labelledby="notif-heading">
    <h2 id="notif-heading" class="flex items-center gap-2 text-sm font-extrabold text-ink">
      <UiAppIcon name="bell" :size="17" class="text-subtle" />
      {{ t('notifications.preferencesTitle') }}
    </h2>
    <p class="mt-0.5 text-xs leading-relaxed text-subtle">{{ t('notifications.preferencesLead') }}</p>

    <div v-if="!authenticated" class="mt-3 rounded-lg border border-subtle-line p-3 text-xs text-muted">
      {{ t('notifications.preferencesSignedOut') }}
      <NuxtLink :to="localePath('/login?redirect=/app/preferences')" class="ms-1 font-bold text-brand-strong underline">
        {{ t('auth.loginCta') }}
      </NuxtLink>
    </div>

    <template v-else>
      <div class="mt-4 rounded-lg border border-subtle-line p-3">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="text-xs font-extrabold text-ink">{{ t('notifications.pushDeviceTitle') }}</p>
            <p class="mt-0.5 text-2xs leading-relaxed text-subtle">
              {{
                !pushAvailable
                  ? t('notifications.pushUnsupported')
                  : !pushConfigured
                    ? t('notifications.pushNotConfigured')
                    : permission === 'denied'
                      ? t('notifications.pushBlocked')
                      : subscribed
                        ? t('notifications.pushConnected')
                        : t('notifications.pushDisconnected')
              }}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            :aria-checked="subscribed"
            :aria-label="t('notifications.pushDeviceTitle')"
            :disabled="pushBusy || !pushAvailable || (!subscribed && !pushConfigured)"
            class="relative h-[1.5rem] w-[2.75rem] shrink-0 rounded-pill border border-subtle-line transition-colors disabled:opacity-50"
            :class="subscribed ? 'bg-brand' : 'bg-sunken'"
            @click="toggleBrowserPush"
          >
            <!-- Explicit sizes: this project remaps Tailwind's spacing scale, so
                 `h-6`/`w-11` are not the standard 24/44px. The knob must stay
                 inside the track in both reading directions. -->
            <span
              class="absolute top-[2px] size-[1.125rem] rounded-pill bg-switch-knob shadow-1 transition-[inset-inline]"
              :class="subscribed ? 'start-[1.375rem]' : 'start-[2px]'"
            />
          </button>
        </div>
        <p v-if="!pushAvailable || !pushConfigured || permission === 'denied'" class="mt-2 text-2xs text-subtle">
          {{ t('notifications.pushBrowserHint') }}
        </p>
      </div>

      <div class="mt-4 flex items-center justify-between gap-3">
        <h3 class="text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-subtle">
          {{ t('notifications.perTypeTitle') }}
        </h3>
        <UiAppButton variant="ghost" size="sm" :loading="saving" @click="toggleAll">
          {{ allOn ? t('notifications.muteAll') : t('notifications.enableAll') }}
        </UiAppButton>
      </div>

      <ul v-if="pending && rows.length === 0" class="mt-2 flex flex-col gap-2" aria-busy="true">
        <li v-for="index in 4" :key="index" class="h-9 animate-pulse rounded-md bg-sunken" />
      </ul>
      <ul v-else class="mt-2 divide-y divide-subtle-line/60">
        <li v-for="row in rows" :key="row.type" class="flex items-center justify-between gap-3 py-2.5">
          <span class="flex min-w-0 items-center gap-2 text-xs font-medium text-ink">
            <UiAppIcon name="bell" :size="14" class="text-subtle" />
            {{ t(`notifications.types.${row.type}`) }}
          </span>
          <button
            type="button"
            role="switch"
            :aria-checked="row.push"
            :aria-label="t(`notifications.types.${row.type}`)"
            :disabled="saving"
            class="relative h-[1.25rem] w-[2.25rem] shrink-0 rounded-pill border border-subtle-line transition-colors disabled:opacity-60"
            :class="row.push ? 'bg-brand' : 'bg-sunken'"
            @click="toggle(row)"
          >
            <span
              class="absolute top-[2px] size-[0.875rem] rounded-pill bg-switch-knob shadow-1 transition-[inset-inline]"
              :class="row.push ? 'start-[1.25rem]' : 'start-[2px]'"
            />
          </button>
        </li>
      </ul>
      <p class="mt-3 text-2xs leading-relaxed text-subtle">{{ t('notifications.preferencesPrivacyNote') }}</p>
    </template>
  </section>
</template>
