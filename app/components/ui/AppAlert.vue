<script setup lang="ts">
// Inline message. The tone maps to a role so assistive tech treats errors as
// errors and notices as notices. Dismissing is optional and explicit.
type Tone = 'info' | 'success' | 'warning' | 'danger'

const props = withDefaults(defineProps<{ tone?: Tone; title: string; dismissible?: boolean }>(), {
  tone: 'info',
  dismissible: false,
})

const dismissed = ref(false)
const tones: Record<Tone, { box: string; icon: 'info' | 'check' | 'alert'; role: 'status' | 'alert' }> = {
  info: { box: 'bg-info-soft text-info border-info/25', icon: 'info', role: 'status' },
  success: { box: 'bg-success-soft text-success border-success/25', icon: 'check', role: 'status' },
  warning: { box: 'bg-warning-soft text-warning border-warning/30', icon: 'alert', role: 'status' },
  danger: { box: 'bg-danger-soft text-danger border-danger/30', icon: 'alert', role: 'alert' },
}
</script>

<template>
  <div
    v-if="!dismissed"
    :role="tones[props.tone].role"
    class="flex items-start gap-3 rounded-md border p-3.5 text-sm"
    :class="tones[props.tone].box"
  >
    <UiAppIcon :name="tones[props.tone].icon" :size="18" class="mt-0.5 shrink-0" />
    <div class="flex-1">
      <p class="font-semibold">{{ props.title }}</p>
      <div v-if="$slots.default" class="mt-0.5 opacity-90"><slot /></div>
    </div>
    <button
      v-if="props.dismissible"
      type="button"
      class="-me-1 -mt-1 grid size-7 shrink-0 place-items-center rounded-sm hover:bg-black/5 dark:hover:bg-white/10"
      @click="dismissed = true"
    >
      <UiAppIcon name="close" :size="14" />
      <span class="sr-only">{{ $t('common.close') }}</span>
    </button>
  </div>
</template>
