<script setup lang="ts">
// Status chips. Colour is never the only signal: the label always says what the
// state is, and the dot is decorative.
type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info'

const props = withDefaults(defineProps<{ tone?: Tone; dot?: boolean }>(), {
  tone: 'neutral',
  dot: false,
})

const tones: Record<Tone, string> = {
  neutral: 'bg-sunken text-muted',
  accent: 'bg-accent-soft text-link',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
}
</script>

<template>
  <span
    class="inline-flex items-center gap-1.5 rounded-pill px-2.5 py-0.5 text-xs font-medium leading-5"
    :class="tones[props.tone]"
  >
    <span v-if="props.dot" class="size-1.5 rounded-pill bg-current" aria-hidden="true" />
    <slot />
  </span>
</template>
