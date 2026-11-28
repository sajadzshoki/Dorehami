<script setup lang="ts">
// Public shell. `<html lang dir>` is set from the locale by `useLocaleHead` on the
// server, so the first paint already has the right direction (no flip flash).
const { t } = useI18n()
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <a
      href="#main-content"
      class="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-sm focus:bg-raised focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:shadow-2"
    >
      {{ t('nav.skipToContent') }}
    </a>

    <LayoutAppHeader />

    <LayoutOfflineBanner />

    <!-- The bottom island floats over the page, so the page needs enough bottom
       room to scroll its last element clear of it on a phone. -->
    <main id="main-content" class="flex-1 pb-[var(--layout-bottom-offset)] md:pb-0" tabindex="-1">
      <slot />
    </main>

    <LayoutAppFooter />
    <LayoutAppBottomNav />
    <UiAppToaster />
  </div>
</template>
