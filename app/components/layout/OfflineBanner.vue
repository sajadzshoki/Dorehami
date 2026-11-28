<script setup lang="ts">
// A clear, non-blocking offline status. The service worker may still serve a
// previously cached public page; anything that writes or reads private data is
// explicitly unavailable. Rendered only on the client to avoid a hydration
// mismatch on the server (which is always "online").
const { t } = useI18n()
const offline = ref(false)

function update() {
  offline.value = !navigator.onLine
}

onMounted(() => {
  update()
  window.addEventListener('online', update)
  window.addEventListener('offline', update)
})

onBeforeUnmount(() => {
  window.removeEventListener('online', update)
  window.removeEventListener('offline', update)
})
</script>

<template>
  <div
    v-if="offline"
    role="status"
    aria-live="polite"
    class="border-b border-amber-300/60 bg-amber-50 px-4 py-2 text-center text-xs font-semibold text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-100"
  >
    {{ t('pwa.offlineBanner') }}
  </div>
</template>
