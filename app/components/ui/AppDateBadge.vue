<script setup lang="ts">
// Event date as a small, art-directed block: weekday on top, day number big,
// month underneath. Four treatments (`tone`) so a page never repeats the same
// date chip next to every single event:
//   * solid  — brand fill, for the featured event
//   * soft   — tinted category colour, the default on cards
//   * paper  — white with a hairline, on photography
//   * ink    — dark, on light editorial panels
//
// The label is a <time> element with a machine-readable datetime, so the visual
// treatment never costs semantics.
const props = withDefaults(
  defineProps<{
    date: string
    /** IANA zone of the event; the date is rendered in that zone. */
    timeZone?: string | undefined
    tone?: 'solid' | 'soft' | 'paper' | 'ink'
    /** Mark today's date with a dot (never the only signal: the card says "today"). */
    highlight?: boolean
    size?: 'sm' | 'md'
  }>(),
  { tone: 'soft', highlight: false, size: 'md' },
)

const { locale, t } = useI18n()
const parts = computed(() => formatEventDate(props.date, locale.value as 'fa' | 'en', props.timeZone))

const tones = {
  solid: 'bg-brand text-brand-on',
  soft: 'bg-brand-soft text-brand-strong ring-1 ring-inset ring-brand/15',
  paper: 'bg-raised text-ink shadow-1',
  ink: 'bg-ink text-canvas',
}

const sizes = {
  sm: { wrapper: 'w-12 px-1 py-1.5', day: 'text-lg leading-none', meta: 'text-[0.5625rem]' },
  md: { wrapper: 'w-14 px-1.5 py-2', day: 'text-xl leading-none', meta: 'text-2xs' },
}
</script>

<template>
  <time
    :datetime="props.date"
    class="inline-flex shrink-0 flex-col items-center rounded-md text-center font-semibold leading-none"
    :class="[tones[props.tone], sizes[props.size].wrapper]"
  >
    <span class="w-full truncate opacity-80" :class="sizes[props.size].meta">{{ parts.weekday }}</span>
    <span class="mt-1 tabular-nums tracking-tight" :class="sizes[props.size].day">{{ parts.day }}</span>
    <span class="mt-1 flex w-full items-center justify-center gap-1 opacity-80" :class="sizes[props.size].meta">
      {{ parts.month }}
      <span v-if="props.highlight" class="size-1 rounded-pill bg-current" aria-hidden="true" />
    </span>
    <span class="sr-only">{{ parts.time }}</span>
    <span v-if="props.highlight" class="sr-only">{{ t('datetime.today') }}</span>
  </time>
</template>
