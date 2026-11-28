<script setup lang="ts">
// Root error boundary for the whole app (Nuxt calls this for client and server
// errors, including 404s). It keeps the locale and direction correct and offers a
// way back instead of a dead end.
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()

const { t } = useI18n()
const localePath = useLocalePath()

const isNotFound = computed(() => props.error?.statusCode === 404)

useSeoMeta({
  title: () => (isNotFound.value ? t('ui.error.notFoundTitle') : t('ui.error.title')),
  robots: 'noindex',
})

function goHome() {
  clearError({ redirect: localePath('/') })
}

function retry() {
  clearError({ redirect: useRoute().fullPath })
}
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-canvas">
    <header class="border-b border-subtle-line">
      <div class="page-container flex h-[var(--layout-header)] items-center">
        <LayoutAppLogo />
      </div>
    </header>

    <main class="page-container flex flex-1 items-center justify-center py-16">
      <div class="w-full max-w-lg">
        <UiAppErrorState
          :title="isNotFound ? t('ui.error.notFoundTitle') : t('ui.error.title')"
          :body="isNotFound ? t('ui.error.notFoundBody') : t('ui.error.body')"
          :status="t('error.status', { status: props.error?.statusCode ?? 500 })"
          @retry="isNotFound ? goHome() : retry()"
        />
      </div>
    </main>
  </div>
</template>
