<script setup lang="ts">
// Organizer profile and verification. Only the owner can edit; verification is
// requested here and decided by a platform admin, never by this page.
import type { OrganizerProfile } from '~/types/events'

const { t } = useI18n()
const localePath = useLocalePath()
const requestFetch = useRequestFetch()
const { authenticated, pending: sessionPending } = useSession()
const toast = useAppToast()

useSeoMeta({ title: () => t('meta.organizer.profile'), robots: 'noindex, nofollow' })

const { data, refresh, error } = await useAsyncData(
  'organizer-profile-page',
  async () => {
    if (!authenticated.value) return { profile: null as OrganizerProfile | null }
    const response = await requestFetch<{ data: { profile: OrganizerProfile | null } }>('/api/v1/me/organizer')
    return response.data
  },
  { watch: [authenticated] },
)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Not found' })
const profile = computed(() => data.value?.profile ?? null)

if (!sessionPending.value && authenticated.value && !profile.value) {
  await navigateTo(localePath('/organizer'))
}

const form = reactive({ displayName: '', bio: '' })
watch(
  profile,
  (value) => {
    form.displayName = value?.displayName ?? ''
    form.bio = value?.bio ?? ''
  },
  { immediate: true },
)
const busy = ref(false)
const message = ref<string | null>(null)
const failure = ref<string | null>(null)

async function save() {
  busy.value = true
  message.value = null
  failure.value = null
  try {
    await $fetch('/api/v1/me/organizer', {
      method: 'PATCH',
      body: { displayName: form.displayName.trim(), bio: form.bio.trim() || null },
    })
    await refresh()
    toast.show(t('organizer.profile.saved'), { tone: 'success' })
  } catch {
    failure.value = t('organizer.error')
  } finally {
    busy.value = false
  }
}

async function requestVerification() {
  busy.value = true
  message.value = null
  failure.value = null
  try {
    await $fetch('/api/v1/me/organizer/verification', { method: 'POST', body: {} })
    await refresh()
    message.value = t('organizer.profile.verificationRequested')
  } catch {
    failure.value = t('organizer.error')
  } finally {
    busy.value = false
  }
}

const canRequest = computed(
  () => profile.value?.verificationStatus === 'unverified' || profile.value?.verificationStatus === 'rejected',
)
</script>

<template>
  <div class="page-container py-8">
    <nav class="flex items-center gap-1.5 text-xs text-subtle">
      <NuxtLink :to="localePath('/organizer')" class="hover:text-ink">{{ t('organizer.title') }}</NuxtLink>
      <UiAppIcon name="chevron-right" :size="13" class="rtl:rotate-180" />
      <span class="text-muted">{{ t('organizer.profile.title') }}</span>
    </nav>

    <div class="mt-4 max-w-2xl">
      <h1 class="text-3xl font-black text-ink">{{ t('organizer.profile.title') }}</h1>
      <p class="mt-1 text-sm text-muted">{{ t('organizer.profile.lead') }}</p>
    </div>

    <UiAppEmptyState
      v-if="!sessionPending && !authenticated"
      class="mt-8"
      icon="user"
      :title="t('organizer.signInRequired')"
    >
      <UiAppButton :to="localePath('/login')">{{ t('auth.verify') }}</UiAppButton>
    </UiAppEmptyState>

    <div v-else-if="profile" class="mt-4 max-w-2xl">
      <section class="mt-6 rounded-xl bg-raised p-5 ring-1 ring-subtle-line/70">
        <h2 class="text-lg font-extrabold text-ink">{{ t('organizer.profile.verification') }}</h2>
        <p class="mt-2">
          <span
            class="rounded-pill px-2.5 py-1 text-2xs font-bold"
            :class="
              profile.verificationStatus === 'verified'
                ? 'bg-success-soft text-success'
                : profile.verificationStatus === 'pending'
                  ? 'bg-warning-soft text-warning'
                  : profile.verificationStatus === 'rejected'
                    ? 'bg-danger-soft text-danger'
                    : 'bg-sunken text-muted'
            "
          >
            {{ t(`organizer.verification.${profile.verificationStatus}`) }}
          </span>
        </p>
        <p class="mt-2 text-sm text-muted">{{ t(`organizer.profile.statusHelp.${profile.verificationStatus}`) }}</p>
        <p v-if="profile.verificationRequestedAt" class="mt-1 text-xs text-subtle">
          {{
            t('organizer.profile.requestedAt', { date: new Date(profile.verificationRequestedAt).toLocaleDateString() })
          }}
        </p>
        <UiAppButton v-if="canRequest" class="mt-4" :loading="busy" icon="check" @click="requestVerification">
          {{ t('organizer.profile.requestVerification') }}
        </UiAppButton>
        <UiAppAlert v-if="message" class="mt-3" tone="success" :title="message" />
        <UiAppAlert v-if="failure" class="mt-3" tone="danger" :title="failure" />
      </section>

      <form class="mt-6 flex flex-col gap-4 rounded-xl bg-raised p-5 ring-1 ring-subtle-line/70" @submit.prevent="save">
        <h2 class="text-lg font-extrabold text-ink">{{ t('organizer.profile.publicDetails') }}</h2>
        <UiAppInput v-model="form.displayName" :label="t('organizer.displayName')" required />
        <div class="flex flex-col gap-1.5">
          <label for="organizer-bio" class="text-sm font-medium text-ink">{{ t('organizer.profile.bio') }}</label>
          <textarea
            id="organizer-bio"
            v-model="form.bio"
            rows="5"
            maxlength="500"
            class="w-full rounded-md border border-strong bg-raised px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none focus-visible:ring-2"
          />
          <p class="text-xs text-subtle">{{ t('organizer.profile.bioHint') }}</p>
        </div>
        <UiAppButton type="submit" :loading="busy">{{ t('organizer.profile.save') }}</UiAppButton>
      </form>
    </div>
  </div>
</template>
