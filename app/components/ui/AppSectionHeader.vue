<script setup lang="ts">
// Section heading with an optional "see all" destination and, on desktop, rail
// arrow controls. One component keeps the vertical rhythm identical across the
// homepage, discovery, and community pages while the *content* below each heading
// stays deliberately different.
withDefaults(
  defineProps<{
    title: string
    hint?: string | undefined
    /** Where "see all" goes, if anywhere. */
    to?: string | undefined
    seeAllLabel?: string | undefined
    /** Eyebrow line above the title (used sparingly). */
    kicker?: string | undefined
  }>(),
  { to: undefined, hint: undefined, seeAllLabel: undefined, kicker: undefined },
)

const emit = defineEmits<{ prev: []; next: [] }>()
const slots = useSlots()
const hasRailControls = computed(() => Boolean(slots.controls))

// Arrows move the rail in the *reading* direction: in RTL "next" scrolls left.
const { isRtl } = useDirection()
</script>

<template>
  <!-- The title block and the actions share a row when they fit and wrap when they
       do not. The controls `shrink-0` and the title `min-w-0` keep a long heading
       from pushing the rail arrows off-screen on a 320px phone. -->
  <div class="mb-5 flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
    <div class="min-w-0 flex-1 basis-[12rem]">
      <p v-if="kicker" class="mb-1 text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-brand-strong">
        {{ kicker }}
      </p>
      <h2 class="text-xl font-extrabold tracking-tight text-balance text-ink sm:text-3xl">{{ title }}</h2>
      <p v-if="hint" class="mt-1 text-sm text-muted">{{ hint }}</p>
    </div>

    <div class="flex shrink-0 items-center gap-2">
      <slot name="action" />
      <NuxtLink
        v-if="to"
        :to="to"
        class="group inline-flex items-center gap-1 rounded-pill px-3 py-1.5 text-sm font-semibold text-ink transition-colors hover:bg-sunken"
      >
        {{ seeAllLabel }}
        <UiAppIcon
          :name="isRtl ? 'arrow-left' : 'arrow-right'"
          :size="16"
          class="transition-transform duration-200 group-hover:-translate-x-0.5 rtl:group-hover:translate-x-0.5"
        />
      </NuxtLink>
      <template v-if="hasRailControls">
        <button
          type="button"
          class="hidden size-9 place-items-center rounded-pill bg-raised text-ink ring-1 ring-subtle-line transition-colors hover:bg-sunken sm:grid"
          :aria-label="$t('a11y.railPrev')"
          @click="emit('prev')"
        >
          <UiAppIcon :name="isRtl ? 'chevron-right' : 'chevron-left'" :size="16" />
        </button>
        <button
          type="button"
          class="hidden size-9 place-items-center rounded-pill bg-raised text-ink ring-1 ring-subtle-line transition-colors hover:bg-sunken sm:grid"
          :aria-label="$t('a11y.railNext')"
          @click="emit('next')"
        >
          <UiAppIcon :name="isRtl ? 'chevron-left' : 'chevron-right'" :size="16" />
        </button>
      </template>
    </div>
  </div>
</template>
