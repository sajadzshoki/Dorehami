<script setup lang="ts">
// A community's identity: a circular mark when a community has its own photo,
// otherwise a monogram on a deterministic hue derived from a fixed palette. The
// circle is deliberate — event photography is a rounded rectangle, communities are
// round, so the two never read as the same kind of object while scanning.
//
// The monogram is chosen from a palette index that is part of the demo data, not
// from a hash, so the same community always looks the same on both locales.
import type { DemoCommunity } from '~/data/events'

const props = withDefaults(
  defineProps<{
    community: DemoCommunity
    /** `card` shows the name and counts; `bare` is the mark only. */
    variant?: 'card' | 'bare'
    size?: 'md' | 'lg'
  }>(),
  { variant: 'card', size: 'md' },
)

const { t, locale } = useI18n()
const { categoryMeta } = useCategory()
const localePath = useLocalePath()
const ja = computed(() => locale.value === 'fa')
const name = computed(() => (ja.value ? props.community.name.fa : props.community.name.en))
const tagline = computed(() => (ja.value ? props.community.tagline.fa : props.community.tagline.en))
const city = computed(() => (ja.value ? props.community.city.fa : props.community.city.en))
const initials = computed(() => (ja.value ? props.community.initials.fa : props.community.initials.en))
const accent = computed(() => categoryMeta(props.community.categories[0] ?? 'culture'))

// Deterministic hue per community, independent of locale and data order.
const hueClasses = [
  'bg-cat-music-soft text-cat-music',
  'bg-cat-outdoors-soft text-cat-outdoors',
  'bg-cat-learning-soft text-cat-learning',
  'bg-cat-food-soft text-cat-food',
  'bg-cat-tech-soft text-cat-tech',
  'bg-cat-culture-soft text-cat-culture',
]
const hue = computed(() => {
  const source = props.community.id
  let sum = 0
  for (const char of source) sum += char.charCodeAt(0)
  return hueClasses[sum % hueClasses.length] ?? hueClasses[0]
})

const markSize = computed(() => (props.size === 'lg' ? 'size-32 sm:size-36' : 'size-24 sm:size-28'))
const alt = computed(() =>
  props.community.image ? (ja.value ? props.community.image.alt.fa : props.community.image.alt.en) : name.value,
)
</script>

<template>
  <NuxtLink
    v-if="props.variant === 'bare'"
    :to="localePath(`/communities/${props.community.id}`)"
    class="group inline-flex w-[9.5rem] flex-col items-center gap-2.5 text-center"
  >
    <span class="relative inline-block">
      <UiAppImage
        v-if="props.community.image"
        :name="props.community.image.name"
        crop="square"
        :alt="alt"
        rounded="pill"
        zoom
        sizes="110px"
        :class="markSize"
      />
      <span
        v-else
        class="grid place-items-center rounded-pill font-extrabold transition-transform duration-300 ease-[var(--ease-spring)] group-hover:-rotate-6"
        :class="[markSize, hue]"
        :style="{ fontSize: props.size === 'lg' ? '2rem' : '1.5rem' }"
        aria-hidden="true"
      >
        {{ initials }}
      </span>
      <span
        class="absolute -bottom-0.5 -end-0.5 grid size-8 place-items-center rounded-pill bg-raised shadow-1"
        :class="accent.fg"
        aria-hidden="true"
      >
        <UiAppIcon :name="accent.icon" :size="15" />
      </span>
    </span>
    <span class="max-w-full">
      <span class="block truncate text-sm font-bold text-ink">{{ name }}</span>
      <span class="block text-2xs text-muted">
        {{ t('communities.members', { count: formatNumber(props.community.members, locale as 'fa' | 'en') }) }}
      </span>
    </span>
  </NuxtLink>

  <NuxtLink
    v-else
    :to="localePath(`/communities/${props.community.id}`)"
    class="group flex h-full flex-col items-center gap-3 rounded-xl bg-raised p-5 text-center ring-1 ring-subtle-line/70 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-2"
  >
    <span class="relative">
      <UiAppImage
        v-if="props.community.image"
        :name="props.community.image.name"
        crop="square"
        :alt="alt"
        rounded="pill"
        zoom
        sizes="128px"
        :class="markSize"
      />
      <span
        v-else
        class="grid place-items-center rounded-pill text-2xl font-extrabold transition-transform duration-300 ease-[var(--ease-spring)] group-hover:-rotate-6"
        :class="[markSize, hue]"
        aria-hidden="true"
      >
        {{ initials }}
      </span>
      <span
        class="absolute -bottom-0.5 -end-0.5 grid size-8 place-items-center rounded-pill bg-raised shadow-1 ring-1 ring-subtle-line/60"
        :class="accent.fg"
        aria-hidden="true"
      >
        <UiAppIcon :name="accent.icon" :size="15" />
      </span>
    </span>

    <span class="block w-full">
      <span class="block truncate text-base font-extrabold text-ink">{{ name }}</span>
      <span class="mt-1 block text-2xs leading-snug text-muted">{{ tagline }}</span>
    </span>

    <span class="mt-auto flex items-center gap-2 text-2xs font-semibold text-subtle">
      <span class="inline-flex items-center gap-1">
        <UiAppIcon name="communities" :size="13" />
        {{ formatNumber(props.community.members, locale as 'fa' | 'en') }}
      </span>
      <span class="size-1 rounded-pill bg-subtle-line" aria-hidden="true" />
      <span>{{ city }}</span>
    </span>
  </NuxtLink>
</template>
