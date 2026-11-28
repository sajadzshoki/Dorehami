<script setup lang="ts">
// Single-select filter chip row with roving arrow-key support. It renders real
// buttons (not links) because filtering happens in page state, and it announces
// the current selection through `aria-pressed`.
export interface ChipOption {
  value: string
  label: string
  icon?: import('~/components/ui/AppIcon.vue').IconName
  /** Optional category for the chip's colour. */
  category?: import('~/data/events').CategoryId
}

const props = withDefaults(
  defineProps<{ options: ChipOption[]; modelValue: string; label: string; scrollable?: boolean }>(),
  { scrollable: true },
)
const emit = defineEmits<{ 'update:modelValue': [string] }>()

const chips = ref<HTMLButtonElement[]>([])
const { isRtl } = useDirection()
const { categoryMeta } = useCategory()

function select(value: string) {
  emit('update:modelValue', value)
}

function onKeydown(event: KeyboardEvent, index: number) {
  const forward = isRtl.value ? 'ArrowLeft' : 'ArrowRight'
  const backward = isRtl.value ? 'ArrowRight' : 'ArrowLeft'
  let next = -1
  if (event.key === forward) next = (index + 1) % props.options.length
  else if (event.key === backward) next = (index - 1 + props.options.length) % props.options.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = props.options.length - 1
  if (next < 0) return
  event.preventDefault()
  const option = props.options[next]
  if (!option) return
  select(option.value)
  chips.value[next]?.focus()
}
</script>

<template>
  <div
    role="group"
    :aria-label="props.label"
    class="flex gap-2"
    :class="
      props.scrollable ? 'overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden' : 'flex-wrap'
    "
  >
    <button
      v-for="(option, index) in props.options"
      :key="option.value"
      ref="chips"
      type="button"
      :aria-pressed="props.modelValue === option.value"
      class="inline-flex shrink-0 items-center gap-1.5 rounded-pill px-3.5 py-2 text-xs font-semibold transition-all duration-150"
      :class="
        props.modelValue === option.value
          ? option.category
            ? [
                categoryMeta(option.category).bg,
                categoryMeta(option.category).fg,
                'ring-2 ring-inset ring-current/25 shadow-1',
              ]
            : 'bg-ink text-canvas shadow-1'
          : 'bg-raised text-muted ring-1 ring-subtle-line hover:text-ink'
      "
      @click="select(option.value)"
      @keydown="onKeydown($event, index)"
    >
      <UiAppIcon v-if="option.icon" :name="option.icon" :size="15" />
      {{ option.label }}
    </button>
  </div>
</template>
