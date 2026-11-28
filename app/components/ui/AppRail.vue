<script setup lang="ts">
// Horizontal discovery rail.
//
// * Native scrolling with scroll-snap (works with touch, trackpads, keyboard).
// * The wrapper is keyboard-scrollable (`tabindex="0"` + `role="group"` with a
//   label) so arrow keys reach it without a mouse.
// * When used with `AppSectionHeader`, the header's arrows call `scroll()`. The
//   direction is converted for RTL: `scrollBy` is physical, reading order is not.
const props = withDefaults(defineProps<{ label: string; step?: number }>(), { step: 0.85 })

const rail = ref<HTMLElement | null>(null)
const { isRtl } = useDirection()

function scroll(direction: 'prev' | 'next') {
  const element = rail.value
  if (!element) return
  const physical = (isRtl.value ? -1 : 1) * (direction === 'next' ? 1 : -1)
  element.scrollBy({ left: physical * element.clientWidth * props.step, behavior: 'smooth' })
}

defineExpose({ scroll })
</script>

<template>
  <div
    ref="rail"
    class="rail -mx-[var(--layout-gutter)] px-[var(--layout-gutter)] pb-2 pt-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)]"
    role="group"
    :aria-label="props.label"
    tabindex="0"
  >
    <slot />
  </div>
</template>
