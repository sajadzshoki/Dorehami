<script setup lang="ts">
// The single mount point for toasts. `aria-live="polite"` means a screen reader
// finishes the current sentence before announcing; the container is a landmark so
// keyboard users can reach the dismiss buttons.
const { toasts, dismiss } = useAppToast()

const tones: Record<'info' | 'success' | 'danger', string> = {
  info: 'bg-raised text-ink border-subtle-line',
  success: 'bg-raised text-ink border-success',
  danger: 'bg-raised text-ink border-danger',
}
</script>

<template>
  <div
    class="pointer-events-none fixed inset-x-0 bottom-[calc(var(--layout-bottom-offset)+0.5rem)] z-50 flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:items-end"
    role="region"
    :aria-label="$t('a11y.notification')"
  >
    <TransitionGroup
      enter-active-class="transition duration-[var(--duration-base)] ease-[var(--ease-standard)]"
      enter-from-class="translate-y-2 opacity-0"
      leave-active-class="transition duration-[var(--duration-fast)] ease-[var(--ease-exit)]"
      leave-to-class="opacity-0"
    >
      <div
        v-for="toast in toasts"
        :key="toast.id"
        class="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-md border px-4 py-3 text-sm shadow-2"
        :class="tones[toast.tone]"
        role="status"
        aria-live="polite"
      >
        <span class="flex-1">{{ toast.message }}</span>
        <button
          type="button"
          class="-me-1 grid size-7 place-items-center rounded-sm text-subtle hover:bg-sunken hover:text-ink"
          @click="dismiss(toast.id)"
        >
          <UiAppIcon name="close" :size="14" />
          <span class="sr-only">{{ $t('common.close') }}</span>
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>
