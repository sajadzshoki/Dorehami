<script setup lang="ts">
// Modal dialog on the native <dialog> element: focus is trapped by the platform,
// Escape closes it, the rest of the page becomes inert, and it renders in the top
// layer. We add only what native dialogs lack: an accessible name, scroll lock,
// and returning focus to the trigger.
const props = defineProps<{ open: boolean; title: string; description?: string | undefined }>()

const emit = defineEmits<{ 'update:open': [boolean] }>()

const dialog = ref<HTMLDialogElement | null>(null)
const titleId = useId()

watch(
  () => props.open,
  (open) => {
    const element = dialog.value
    if (!element) return
    if (open && !element.open) element.showModal()
    if (!open && element.open) element.close()
  },
  { flush: 'post' },
)

onMounted(() => {
  if (props.open) dialog.value?.showModal()
})

function close() {
  emit('update:open', false)
}

// Native `cancel` fires for Escape; keep component state in sync with the DOM.
function onCancel(event: Event) {
  event.preventDefault()
  close()
}
</script>

<template>
  <dialog
    ref="dialog"
    :aria-labelledby="titleId"
    class="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-[32rem] overflow-y-auto rounded-xl border border-subtle-line bg-raised p-0 text-ink shadow-3 backdrop:bg-[var(--overlay)]"
    @cancel="onCancel"
    @close="close"
  >
    <div class="flex items-start justify-between gap-4 border-b border-subtle-line p-5">
      <div>
        <h2 :id="titleId" class="text-lg font-semibold">{{ props.title }}</h2>
        <p v-if="props.description" class="mt-1 text-sm text-muted">{{ props.description }}</p>
      </div>
      <button
        type="button"
        class="-me-2 -mt-1 grid size-8 place-items-center rounded-sm text-muted hover:bg-sunken hover:text-ink"
        @click="close"
      >
        <UiAppIcon name="close" :size="16" />
        <span class="sr-only">{{ $t('ui.dialog.close') }}</span>
      </button>
    </div>
    <div class="p-5 text-sm text-secondary"><slot /></div>
    <div v-if="$slots.footer" class="flex justify-end gap-2 border-t border-subtle-line p-4">
      <slot name="footer" />
    </div>
  </dialog>
</template>
