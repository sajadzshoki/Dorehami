<script setup lang="ts">
// Tabs implemented with the ARIA tabs pattern: roving tabindex, arrow keys move
// between tabs, Home/End jump to the ends, and the panel is labelled by its tab.
// Direction-aware: the arrow keys follow reading direction (RTL flips them).
export interface TabItem {
  id: string
  label: string
}

const props = defineProps<{ items: TabItem[]; modelValue: string; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [string] }>()

const { isRtl } = useDirection()
const tabs = ref<HTMLButtonElement[]>([])

function select(id: string) {
  emit('update:modelValue', id)
}

function onKeydown(event: KeyboardEvent, index: number) {
  const forward = isRtl.value ? 'ArrowLeft' : 'ArrowRight'
  const backward = isRtl.value ? 'ArrowRight' : 'ArrowLeft'
  let next = -1
  if (event.key === forward) next = (index + 1) % props.items.length
  else if (event.key === backward) next = (index - 1 + props.items.length) % props.items.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = props.items.length - 1
  if (next < 0) return
  event.preventDefault()
  const item = props.items[next]
  if (!item) return
  select(item.id)
  tabs.value[next]?.focus()
}
</script>

<template>
  <div>
    <div role="tablist" :aria-label="props.label" class="flex gap-1 border-b border-subtle-line">
      <button
        v-for="(item, index) in props.items"
        :id="`tab-${item.id}`"
        :key="item.id"
        ref="tabs"
        role="tab"
        type="button"
        :aria-selected="props.modelValue === item.id"
        :aria-controls="`panel-${item.id}`"
        :tabindex="props.modelValue === item.id ? 0 : -1"
        class="-mb-px border-b-2 px-3 py-2.5 text-sm font-medium transition-colors duration-[var(--duration-fast)]"
        :class="
          props.modelValue === item.id
            ? 'border-accent text-ink'
            : 'border-transparent text-muted hover:border-strong hover:text-ink'
        "
        @click="select(item.id)"
        @keydown="onKeydown($event, index)"
      >
        {{ item.label }}
      </button>
    </div>
    <div
      v-for="item in props.items"
      :id="`panel-${item.id}`"
      :key="item.id"
      role="tabpanel"
      :aria-labelledby="`tab-${item.id}`"
      :hidden="props.modelValue !== item.id"
      class="pt-4"
    >
      <slot :name="item.id" />
    </div>
  </div>
</template>
