<script setup lang="ts">
// Sign-in: one field, one code. No password, no social login, no account chooser.
//
// This page exists because event registration is only real if a visitor can
// become a member in the same visit. It talks to the Phase 3 OTP endpoints and
// never receives a token — the session is an httpOnly cookie.
const { t, locale } = useI18n()
const { isRtl } = useDirection()
const localePath = useLocalePath()
const route = useRoute()
const { authenticated, user, reload, signOut } = useSession()
const { status: devStatus, load: loadDevStatus } = useDevStatus()

onMounted(() => {
  if (import.meta.dev) void loadDevStatus()
})

useSeoMeta({
  title: () => t('meta.login.title'),
  description: () => t('meta.login.description'),
  robots: 'noindex, nofollow',
})

const phone = ref('')
const code = ref('')
const step = ref<'phone' | 'code'>('phone')
const busy = ref(false)
const error = ref('')
const resendIn = ref(0)
let timer: ReturnType<typeof setInterval> | undefined

const redirect = computed(() => safeRedirect(route.query.redirect))

function startCooldown(seconds: number) {
  resendIn.value = seconds
  clearInterval(timer)
  timer = setInterval(() => {
    resendIn.value = Math.max(0, resendIn.value - 1)
    if (resendIn.value === 0) clearInterval(timer)
  }, 1000)
}

onBeforeUnmount(() => clearInterval(timer))

async function requestCode() {
  error.value = ''
  busy.value = true
  try {
    const response = await $fetch<{ data: { resendAfter: number } }>('/api/v1/auth/otp/request', {
      method: 'POST',
      body: { phone: phone.value, locale: locale.value },
    })
    step.value = 'code'
    startCooldown(response.data.resendAfter)
    // Development only: the server returned no code, but the fixed local code is
    // public in development and saves a copy/paste. Production never reaches here.
    if (devStatus.value.devOtpEnabled && devStatus.value.code) code.value = devStatus.value.code
  } catch (failure) {
    error.value = errorMessage(failure)
  } finally {
    busy.value = false
  }
}

async function verify() {
  error.value = ''
  busy.value = true
  try {
    await $fetch('/api/v1/auth/otp/verify', {
      method: 'POST',
      body: { phone: phone.value, code: code.value, locale: locale.value },
    })
    await reload()
    await navigateTo(redirect.value)
  } catch (failure) {
    error.value = errorMessage(failure)
  } finally {
    busy.value = false
  }
}

function errorMessage(failure: unknown): string {
  const body = (failure as { data?: { error?: { code?: string } } })?.data
  const known = body?.error?.code
  const messages: Record<string, string> = {
    OTP_INVALID: t('auth.errors.code'),
    OTP_EXPIRED: t('auth.errors.expired'),
    OTP_LOCKED: t('auth.errors.locked'),
    OTP_COOLDOWN: t('auth.errors.cooldown'),
    RATE_LIMITED: t('auth.errors.rateLimited'),
    PROVIDER_UNAVAILABLE: t('auth.errors.provider'),
    VALIDATION_FAILED: t('auth.errors.phone'),
  }
  return (known && messages[known]) || t('auth.errors.generic')
}

function useDemoPhone() {
  if (devStatus.value.demoPhone) phone.value = devStatus.value.demoPhone
}

async function signOutHere() {
  await signOut()
  await navigateTo(localePath('/login'))
}
</script>

<template>
  <div class="page-container py-10">
    <div class="mx-auto max-w-md">
      <section v-if="authenticated" class="rounded-xl bg-raised p-6 shadow-2 ring-1 ring-subtle-line/70">
        <h1 class="text-2xl font-black text-ink">{{ t('auth.signedInTitle') }}</h1>
        <p class="mt-2 text-sm text-muted">
          {{ t('auth.signedInBody', { name: user?.displayName || user?.phone || '' }) }}
        </p>
        <div class="mt-5 flex flex-wrap gap-2">
          <UiAppButton :to="localePath('/me/registrations')" icon="ticket">{{ t('nav.yourEvents') }}</UiAppButton>
          <UiAppButton :to="localePath('/organizer')" variant="secondary" icon="communities">
            {{ t('nav.organizer') }}
          </UiAppButton>
          <UiAppButton variant="ghost" @click="signOutHere">{{ t('auth.signOut') }}</UiAppButton>
        </div>
      </section>

      <section v-else class="rounded-xl bg-raised p-6 shadow-2 ring-1 ring-subtle-line/70">
        <p class="text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-brand-strong">
          {{ t('auth.eyebrow') }}
        </p>
        <h1 class="mt-1 text-2xl font-black text-ink">{{ t('auth.title') }}</h1>
        <p class="mt-2 text-sm text-muted">{{ t('auth.lead') }}</p>

        <form class="mt-6 flex flex-col gap-4" @submit.prevent="step === 'phone' ? requestCode() : verify()">
          <UiAppInput
            id="phone"
            v-model="phone"
            type="tel"
            autocomplete="tel"
            :label="t('auth.phoneLabel')"
            placeholder="0912 000 0000"
            :disabled="step === 'code' || busy"
          />

          <UiAppInput
            v-if="step === 'code'"
            id="code"
            v-model="code"
            type="text"
            autocomplete="one-time-code"
            :label="t('auth.codeLabel')"
            :hint="t('auth.codeHint', { phone })"
            placeholder="000000"
          />

          <UiAppAlert v-if="error" tone="danger" :title="t('auth.errorTitle')">{{ error }}</UiAppAlert>

          <UiAppButton type="submit" block :loading="busy" :icon-end="isRtl ? 'arrow-left' : 'arrow-right'">
            {{ step === 'phone' ? t('auth.sendCode') : t('auth.verify') }}
          </UiAppButton>

          <div v-if="step === 'code'" class="flex items-center justify-between gap-2 text-xs">
            <button type="button" class="text-muted underline" @click="step = 'phone'">
              {{ t('auth.changePhone') }}
            </button>
            <button
              type="button"
              class="text-brand-strong disabled:text-subtle"
              :disabled="resendIn > 0 || busy"
              @click="requestCode"
            >
              {{ resendIn > 0 ? t('auth.resendIn', { seconds: resendIn }) : t('auth.resend') }}
            </button>
          </div>
        </form>

        <div
          v-if="devStatus.devOtpEnabled"
          class="mt-4 rounded-lg border border-dashed border-warning/40 bg-warning-soft p-3 text-warning"
        >
          <p class="text-2xs font-bold uppercase tracking-[var(--tracking-wide)]">
            {{ t('auth.devTitle') }}
          </p>
          <p class="mt-1 text-xs leading-relaxed">{{ t('auth.devBody') }}</p>
          <div class="mt-2 flex flex-wrap items-center gap-2">
            <code class="rounded-sm bg-raised px-2 py-1 font-mono text-sm font-bold text-ink" dir="ltr">
              {{ devStatus.code }}
            </code>
            <button
              v-if="devStatus.demoPhone"
              type="button"
              class="rounded-pill border border-warning/40 px-2.5 py-1 text-2xs font-bold hover:bg-raised"
              @click="useDemoPhone"
            >
              {{ t('auth.devDemoPhone', { phone: devStatus.demoPhone }) }}
            </button>
          </div>
          <p class="mt-1.5 text-2xs opacity-80">{{ t('auth.devHint') }}</p>
        </div>

        <p class="mt-4 text-2xs leading-relaxed text-subtle">{{ t('auth.privacyNote') }}</p>
      </section>
    </div>
  </div>
</template>
