<script setup lang="ts">
// The brand mark, drawn from the supplied artwork rather than hand-drawn svg.
//
// One source (`/brand/mark.svg`, generated from `public/brand/source.png`) feeds
// the header, the footer and the browser icon, so a re-skin replaces one file.
// The artwork is square with breathing room on every side, so it needs no crop:
// it is shown at its intrinsic ratio inside a rounded tile.
//
// Decorative by default — the accessible name belongs to the link that wraps it.
// Pass `label` only when the mark stands alone.
withDefaults(
  defineProps<{
    /** Rendered edge length in px. 24–72 is the intended range. */
    size?: number
    /** Rounded tile behind the artwork, or the bare mark. */
    shape?: 'tile' | 'none'
    /** Accessible name; omit when a surrounding link already names the mark. */
    label?: string | undefined
  }>(),
  { size: 32, shape: 'tile', label: undefined },
)
</script>

<template>
  <span
    class="grid shrink-0 place-items-center overflow-hidden rounded-[28%]"
    :class="shape === 'tile' ? 'bg-brand-soft' : ''"
    :style="{ width: `${size}px`, height: `${size}px` }"
  >
    <img
      src="/brand/mark-512.webp"
      alt=""
      :width="size"
      :height="size"
      :aria-hidden="label ? undefined : 'true'"
      :aria-label="label"
      :role="label ? 'img' : undefined"
      class="size-full object-contain"
      decoding="async"
    />
  </span>
</template>
