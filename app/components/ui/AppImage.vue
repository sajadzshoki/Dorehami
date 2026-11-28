<script setup lang="ts">
// Responsive image from the local asset manifest.
//
// The component never receives a raw path: it receives a source name and a crop,
// and resolves `srcset` from the generated manifest. Replacing the photography
// later means rebuilding the manifest, not editing components.
import { mediaManifest, type MediaCrop, type MediaName } from '~/data/media.generated'

const props = withDefaults(
  defineProps<{
    /** Source name from the media manifest (e.g. "rooftop"). */
    name: MediaName | string
    crop?: MediaCrop
    /** `sizes` attribute — describe the rendered width per breakpoint. */
    sizes?: string
    alt: string
    /** Above-the-fold images load eagerly; everything else is lazy. */
    eager?: boolean
    /** Crop shape; the frame owns the aspect ratio so layout never jumps. */
    rounded?: 'none' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'pill' | 'leaf' | 'arch'
    /** Add the zoom-on-hover interaction (used on links/cards). */
    zoom?: boolean
    /** Dark gradient behind overlaid text. */
    scrim?: boolean
    /** `object-position` for art-directed framing. */
    position?: string | undefined
  }>(),
  {
    crop: 'card',
    sizes: '(max-width: 640px) 92vw, (max-width: 1024px) 48vw, 33vw',
    eager: false,
    rounded: 'lg',
    zoom: false,
    scrim: false,
    position: '50% 50%',
  },
)

// Resolve the requested source; fall back to the largest crop that exists so a
// missing art direction never produces an empty frame.
const entry = computed(
  () =>
    (
      mediaManifest as Record<
        string,
        { aspect: Record<string, number>; variants: Record<string, { src: string; width: number; height: number }[]> }
      >
    )[props.name],
)
const effectiveCrop = computed(() => {
  const variants = entry.value?.variants
  if (variants?.[props.crop]?.length) return props.crop
  const fallback = Object.entries(variants ?? {}).sort(
    (a, b) => (b[1].at(-1)?.width ?? 0) - (a[1].at(-1)?.width ?? 0),
  )[0]
  return (fallback?.[0] ?? props.crop) as MediaCrop
})
const source = computed(() => entry.value?.variants?.[effectiveCrop.value] ?? [])

const srcset = computed(() => source.value.map((variant) => `${variant.src} ${variant.width}w`).join(', '))
const fallback = computed(() => source.value.at(-1)?.src ?? '')

const radius: Record<string, string> = {
  none: '',
  sm: 'rounded-sm',
  md: 'rounded-md',
  lg: 'rounded-lg',
  xl: 'rounded-xl',
  '2xl': 'rounded-2xl',
  pill: 'rounded-pill',
  leaf: 'corner-leaf',
  arch: 'corner-arch',
}

// The frame's ratio comes from the manifest, so a rebuild with different crops
// cannot reintroduce layout shift.
const aspect = computed(() => {
  const ratio = entry.value?.aspect[effectiveCrop.value]
  return ratio
    ? String(ratio)
    : props.crop === 'wide'
      ? '1.6'
      : props.crop === 'tall'
        ? '0.75'
        : props.crop === 'square'
          ? '1'
          : '1.3333'
})
</script>

<template>
  <div
    class="media"
    :class="[radius[props.rounded], { 'media-zoom': props.zoom, 'media-scrim': props.scrim }]"
    :style="{ aspectRatio: aspect }"
  >
    <img
      v-if="fallback"
      :src="fallback"
      :srcset="srcset"
      :sizes="props.sizes"
      :alt="props.alt"
      :loading="props.eager ? 'eager' : 'lazy'"
      :fetchpriority="props.eager ? 'high' : 'auto'"
      :style="{ objectPosition: props.position }"
      decoding="async"
    />
    <slot />
  </div>
</template>
