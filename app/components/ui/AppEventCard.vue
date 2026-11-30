<script setup lang="ts">
// The workhorse event card. One component, three deliberate compositions, so the
// grid on the discovery page is a mix of shapes rather than a wall of identical
// rectangles:
//   * `portrait` — tall photo, metadata below (used in the main grid)
//   * `wide`     — photo side by side with details (used in the featured rail)
//   * `compact`  — no photo; a date badge and two lines (used in dense rails)
//
// The whole card is one link. Hover/focus lift the photo and the arrow, never the
// layout — nothing shifts, so the grid stays calm while scanning.
import type { DemoEvent } from '~/data/events'

const props = withDefaults(
  defineProps<{
    event: DemoEvent
    variant?: 'portrait' | 'wide' | 'compact'
    /** First image on the page: load it eagerly. */
    eager?: boolean
    /** Show the saved (bookmark) control. */
    saved?: boolean
  }>(),
  { variant: 'portrait', eager: false, saved: false },
)

const { t, locale } = useI18n()
const localePath = useLocalePath()
const { isRtl } = useDirection()
const ja = computed(() => locale.value === 'fa')
const title = computed(() => (ja.value ? props.event.title.fa : props.event.title.en))
const city = computed(() => (ja.value ? props.event.city.fa : props.event.city.en))
const venue = computed(() => (ja.value ? props.event.venue.fa : props.event.venue.en))
const alt = computed(() => (ja.value ? props.event.image.alt.fa : props.event.image.alt.en))
const parts = computed(() => formatEventDate(props.event.startsAt, locale.value as 'fa' | 'en', props.event.timeZone))
const relative = computed(() =>
  relativeDayLabel(props.event.startsAt, locale.value as 'fa' | 'en', t, new Date(), props.event.timeZone),
)
const spotsLeft = computed(() => props.event.capacity - props.event.registered)
const nearlyFull = computed(() => spotsLeft.value > 0 && spotsLeft.value <= 3)
const full = computed(() => spotsLeft.value <= 0)
const priceLabel = computed(() => (ja.value ? props.event.priceLabel.fa : props.event.priceLabel.en))
const arrow = computed(() => (isRtl.value ? 'arrow-left' : 'arrow-right'))
</script>

<template>
  <!-- ---------- portrait: tall photo above metadata ---------- -->
  <NuxtLink
    v-if="props.variant === 'portrait'"
    :to="localePath(`/events/${props.event.id}`)"
    class="group flex h-full flex-col overflow-hidden rounded-lg bg-raised ring-1 ring-subtle-line/70 transition-all duration-200 ease-[var(--ease-standard)] hover:-translate-y-0.5 hover:shadow-2"
  >
    <div class="relative">
      <UiAppImage
        :name="props.event.image.name"
        :crop="props.event.image.crop === 'wide' ? 'card' : props.event.image.crop"
        :alt="alt"
        :eager="props.eager"
        :position="props.event.image.position"
        rounded="none"
        zoom
        sizes="(max-width: 640px) 88vw, (max-width: 1024px) 44vw, 30vw"
      />
      <div class="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3">
        <span class="rounded-pill bg-raised/95 px-2.5 py-1 text-2xs font-bold text-ink shadow-1">
          {{ relative }}
        </span>
        <UiAppBadge v-if="full" tone="danger" dot>{{ t('ui.badge.full') }}</UiAppBadge>
        <UiAppBadge v-else-if="nearlyFull" tone="warning" dot>{{
          t('event.spotsLeft', { count: formatNumber(spotsLeft, locale as 'fa' | 'en') })
        }}</UiAppBadge>
      </div>
      <div class="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3">
        <UiAppCategoryChip :category="props.event.category" class="bg-raised/95 shadow-1" />
        <span
          v-if="props.event.price === 'free'"
          class="rounded-pill bg-ink/85 px-2.5 py-1 text-2xs font-bold text-canvas backdrop-blur-sm"
        >
          {{ t('common.free') }}
        </span>
      </div>
    </div>

    <div class="flex flex-1 flex-col gap-2 p-4">
      <div class="flex items-baseline justify-between gap-2 text-xs text-subtle">
        <span class="flex items-center gap-1.5">
          <UiAppIcon name="clock" :size="14" />
          <time :datetime="props.event.startsAt">{{ parts.weekday }} {{ parts.time }}</time>
        </span>
        <span v-if="props.event.format === 'online'" class="flex items-center gap-1 font-medium text-cat-tech">
          <UiAppIcon name="globe" :size="13" />
          {{ t('common.online') }}
        </span>
      </div>

      <h3 class="text-base font-bold leading-snug text-ink">
        <span class="line-clamp-2">{{ title }}</span>
      </h3>

      <p class="mt-auto flex items-center gap-1.5 text-xs text-muted">
        <UiAppIcon name="pin" :size="14" class="shrink-0" />
        <span class="truncate">{{ city }} · {{ venue }}</span>
      </p>

      <div class="mt-1 flex items-center justify-between border-t border-subtle-line/70 pt-3">
        <UiAppAvatar :name="ja ? props.event.hostName.fa : props.event.hostName.en" size="sm" />
        <span class="flex items-center gap-1 text-xs font-semibold text-ink">
          {{ priceLabel }}
          <UiAppIcon
            :name="arrow"
            :size="14"
            class="transition-transform duration-200 group-hover:-translate-x-0.5 rtl:group-hover:translate-x-0.5"
          />
        </span>
      </div>
    </div>
  </NuxtLink>

  <!-- ---------- wide: image beside details ---------- -->
  <NuxtLink
    v-else-if="props.variant === 'wide'"
    :to="localePath(`/events/${props.event.id}`)"
    class="group grid overflow-hidden rounded-xl bg-raised ring-1 ring-subtle-line/70 transition-all duration-200 ease-[var(--ease-standard)] hover:-translate-y-0.5 hover:shadow-2 sm:grid-cols-[minmax(0,15rem)_1fr]"
  >
    <div class="relative">
      <UiAppImage
        :name="props.event.image.name"
        crop="card"
        :alt="alt"
        :eager="props.eager"
        :position="props.event.image.position"
        rounded="none"
        zoom
        class="h-full"
        sizes="(max-width: 640px) 92vw, 320px"
      />
      <span class="absolute start-3 top-3 rounded-pill bg-raised/95 px-2.5 py-1 text-2xs font-bold text-ink shadow-1">
        {{ relative }}
      </span>
    </div>

    <div class="flex flex-col gap-2 p-5">
      <div class="flex flex-wrap items-center gap-2">
        <UiAppCategoryChip :category="props.event.category" />
        <span v-if="props.event.format === 'online'" class="text-2xs font-semibold text-cat-tech">
          {{ t('common.online') }}
        </span>
      </div>

      <h3 class="text-lg font-bold leading-snug text-ink">{{ title }}</h3>
      <p class="line-clamp-2 text-sm text-muted">{{ ja ? props.event.summary.fa : props.event.summary.en }}</p>

      <dl class="mt-auto grid grid-cols-2 gap-x-3 gap-y-1.5 pt-2 text-xs text-muted">
        <div class="flex items-center gap-1.5">
          <dt class="sr-only">{{ t('event.dateAndTime') }}</dt>
          <UiAppIcon name="calendar-day" :size="14" />
          <dd>{{ parts.day }} {{ parts.month }} · {{ parts.time }}</dd>
        </div>
        <div class="flex items-center gap-1.5">
          <dt class="sr-only">{{ t('event.location') }}</dt>
          <UiAppIcon name="pin" :size="14" />
          <dd class="truncate">{{ city }}</dd>
        </div>
        <div class="flex items-center gap-1.5">
          <dt class="sr-only">{{ t('event.price') }}</dt>
          <UiAppIcon name="ticket" :size="14" />
          <dd>{{ priceLabel }}</dd>
        </div>
        <div class="flex items-center gap-1.5">
          <dt class="sr-only">{{ t('event.spots') }}</dt>
          <UiAppIcon name="communities" :size="14" />
          <dd>
            {{
              t('event.spotsOf', {
                registered: formatNumber(props.event.registered, locale as 'fa' | 'en'),
                capacity: formatNumber(props.event.capacity, locale as 'fa' | 'en'),
              })
            }}
          </dd>
        </div>
      </dl>
    </div>
  </NuxtLink>

  <!-- ---------- compact: date badge + two lines, no photo ---------- -->
  <NuxtLink
    v-else
    :to="localePath(`/events/${props.event.id}`)"
    class="group flex items-center gap-3 rounded-md bg-raised px-3 py-3 ring-1 ring-subtle-line/70 transition-colors duration-200 hover:bg-sunken"
  >
    <UiAppDateBadge
      :date="props.event.startsAt"
      :time-zone="props.event.timeZone"
      size="sm"
      :tone="props.event.price === 'free' ? 'soft' : 'paper'"
    />
    <div class="min-w-0 flex-1">
      <p class="truncate text-sm font-semibold text-ink">{{ title }}</p>
      <p class="mt-0.5 flex items-center gap-1.5 truncate text-xs text-subtle">
        <UiAppIcon name="pin" :size="12" class="shrink-0" />
        {{ city }} · {{ parts.time }}
      </p>
    </div>
    <UiAppIcon
      :name="arrow"
      :size="16"
      class="shrink-0 text-subtle transition-transform duration-200 group-hover:-translate-x-0.5 rtl:group-hover:translate-x-0.5"
    />
  </NuxtLink>
</template>
