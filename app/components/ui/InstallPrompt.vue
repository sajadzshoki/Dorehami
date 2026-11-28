<script setup lang="ts">
// Installability is progressive enhancement. Chromium fires `beforeinstallprompt`
// (which must be deferred to a user gesture); iOS Safari has no prompt event and
// gets short, honest Add-to-Home-Screen instructions. Nothing here claims the app
// is installed when it is not.
const { t, locale } = useI18n()
const { brand } = useBrand()

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const promptEvent = ref<BeforeInstallPromptEvent | null>(null)
const installed = ref(false)
const isIos = ref(false)
const busy = ref(false)

function standalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

onMounted(() => {
  installed.value = standalone()
  const ua = navigator.userAgent
  isIos.value = /iPad|iPhone|iPod/.test(ua) && !/CriOS|FxiOS/.test(ua)
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    promptEvent.value = event as BeforeInstallPromptEvent
  })
  window.addEventListener('appinstalled', () => {
    installed.value = true
    promptEvent.value = null
  })
})

async function install() {
  if (!promptEvent.value) return
  busy.value = true
  try {
    await promptEvent.value.prompt()
    const choice = await promptEvent.value.userChoice
    if (choice.outcome === 'accepted') installed.value = true
    promptEvent.value = null
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section
    v-if="!installed"
    class="rounded-xl bg-raised p-4 ring-1 ring-subtle-line/70 sm:p-5"
    aria-labelledby="install-heading"
  >
    <h2 id="install-heading" class="flex items-center gap-2 text-sm font-extrabold text-ink">
      <UiAppIcon name="download" :size="17" class="text-subtle" />
      {{ t('pwa.installTitle') }}
    </h2>
    <p class="mt-1 text-xs leading-relaxed text-subtle">
      {{ t('pwa.installLead', { name: locale === 'fa' ? brand.nameFa : brand.nameEn }) }}
    </p>

    <UiAppButton
      v-if="promptEvent"
      class="mt-3"
      variant="secondary"
      size="sm"
      icon="download"
      :loading="busy"
      @click="install"
    >
      {{ t('pwa.installAction') }}
    </UiAppButton>
    <p v-else-if="isIos" class="mt-3 text-xs leading-relaxed text-muted">
      {{ t('pwa.iosInstructions') }}
    </p>
    <p v-else class="mt-3 text-xs leading-relaxed text-subtle">
      {{ t('pwa.installUnavailable') }}
    </p>
  </section>
</template>
