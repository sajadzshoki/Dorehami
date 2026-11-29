<script setup lang="ts">
// Menu button + menu, following the WAI-ARIA menu-button pattern: ArrowDown/
// ArrowUp open and move, Home/End jump, Escape closes and restores focus, and a
// pointer-down outside dismisses. Items are real buttons — no clickable divs.
import type { IconName } from '~/components/ui/AppIcon.vue'

export interface DropdownItem {
  id: string
  label: string
  icon?: IconName
  danger?: boolean
}

const props = withDefaults(defineProps<{ label: string; items: DropdownItem[]; align?: 'start' | 'end' }>(), {
  align: 'end',
})

const emit = defineEmits<{ select: [string] }>()

const open = ref(false)
const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const menuItems = ref<HTMLButtonElement[]>([])
const activeIndex = ref(-1)

async function openMenu() {
  open.value = true
  activeIndex.value = 0
  await nextTick()
  menuItems.value[0]?.focus()
}

function closeMenu(restoreFocus = true) {
  open.value = false
  activeIndex.value = -1
  if (restoreFocus) trigger.value?.focus()
}

function focusItem(index: number) {
  const count = props.items.length
  if (count === 0) return
  activeIndex.value = (index + count) % count
  menuItems.value[activeIndex.value]?.focus()
}

function onTriggerKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    void openMenu()
  }
}

function onMenuKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    focusItem(activeIndex.value + 1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    focusItem(activeIndex.value - 1)
  } else if (event.key === 'Home') {
    event.preventDefault()
    focusItem(0)
  } else if (event.key === 'End') {
    event.preventDefault()
    focusItem(props.items.length - 1)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    closeMenu()
  } else if (event.key === 'Tab') {
    closeMenu(false)
  }
}

function onPointerDown(event: PointerEvent) {
  if (root.value && !root.value.contains(event.target as Node)) closeMenu(false)
}

onMounted(() => document.addEventListener('pointerdown', onPointerDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onPointerDown))

function choose(id: string) {
  emit('select', id)
  closeMenu()
}
</script>

<template>
  <div ref="root" class="relative inline-block">
    <button
      ref="trigger"
      type="button"
      class="inline-flex h-11 items-center gap-2 rounded-md border border-strong bg-raised px-3 text-sm font-medium text-ink hover:bg-sunken"
      aria-haspopup="menu"
      :aria-expanded="open"
      :aria-label="props.label"
      @click="open ? closeMenu() : openMenu()"
      @keydown="onTriggerKeydown"
    >
      <UiAppIcon name="menu" :size="16" />
      <span class="sr-only sm:not-sr-only">{{ props.label }}</span>
    </button>

    <div
      v-if="open"
      role="menu"
      :aria-label="props.label"
      class="absolute top-[calc(100%+6px)] z-30 min-w-48 rounded-md border border-subtle-line bg-raised p-1 shadow-2"
      :class="props.align === 'end' ? 'end-0' : 'start-0'"
      @keydown="onMenuKeydown"
    >
      <button
        v-for="(item, index) in props.items"
        :key="item.id"
        ref="menuItems"
        role="menuitem"
        type="button"
        :tabindex="index === activeIndex ? 0 : -1"
        class="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-start text-sm hover:bg-sunken"
        :class="item.danger ? 'text-danger' : 'text-ink'"
        @click="choose(item.id)"
      >
        <UiAppIcon v-if="item.icon" :name="item.icon" :size="16" />
        {{ item.label }}
      </button>
    </div>
  </div>
</template>
