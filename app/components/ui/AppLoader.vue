<script setup lang="ts">
// The app's one loading indicator.
//
// It is deliberately an inline SVG rather than a font character or a GIF: the
// stroke is animated with CSS on a circle the browser already draws, so it stays
// crisp at any size and inherits `currentColor`. To adopt the final artwork, drop
// a new `.svg` in and change the `<path>` below — nothing else in the app needs to
// change, because every loading state goes through this component (AppButton,
// AppLoadingShell, page-level spinners).
//
// Accessibility: the component is decorative by default, since it always appears
// inside a region that already announces its busy state (`aria-busy`,
// `role="status"`). Pass `label` when it stands alone.
withDefaults(
  defineProps<{
    /** Rendered size in px. */
    size?: number
    /** Stroke width in the 24-unit viewBox; 2.5 reads well from 16px up. */
    stroke?: number
    /** Visible text next to the ring (already translated by the caller). */
    label?: string | undefined
    /** Screen-reader-only text when the ring carries no visible label. */
    srLabel?: string | undefined
  }>(),
  { size: 20, stroke: 2.5, label: undefined, srLabel: undefined },
)
</script>

<template>
  <span class="inline-flex items-center gap-2" :role="label || srLabel ? 'status' : undefined">
    <svg
      :width="size"
      :height="size"
      viewBox="0 0 24 24"
      fill="none"
      class="shrink-0 animate-spin"
      :aria-hidden="label || srLabel ? undefined : 'true'"
      focusable="false"
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.4" opacity="0.22" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
    </svg>
    <span v-if="label" class="text-current">{{ label }}</span>
    <span v-if="srLabel && !label" class="sr-only">{{ srLabel }}</span>
  </span>
</template>
