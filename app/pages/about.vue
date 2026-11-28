<script setup lang="ts">
// About — an editorial page, deliberately calmer than discovery. It uses one large
// photograph, a typographic promise, and a three-column principle list; no cards.
import { demoCommunities, demoEvents } from '~/data/events'
import { categories } from '~/config/categories'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const { isRtl } = useDirection()
const ja = computed(() => locale.value === 'fa')

useSeoMeta({
  title: () => t('meta.about.title'),
  description: () => t('meta.about.description'),
})

const principles = ['honest', 'native', 'private'] as const
const numbers = computed(() => [
  { value: formatNumber(demoEvents.length, locale.value as 'fa' | 'en'), label: t('about.numbers.events') },
  {
    value: formatNumber(new Set(demoEvents.map((event) => event.cityId)).size, locale.value as 'fa' | 'en'),
    label: t('about.numbers.cities'),
  },
  { value: formatNumber(categories.length, locale.value as 'fa' | 'en'), label: t('about.numbers.categories') },
  { value: formatNumber(demoCommunities.length, locale.value as 'fa' | 'en'), label: t('community.members') },
])
</script>

<template>
  <div class="pb-10">
    <!-- Opening: type on one side, a single photograph on the other. -->
    <section class="page-container grid gap-8 pb-6 pt-10 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:pt-14">
      <div>
        <p
          class="inline-flex items-center gap-1.5 rounded-pill bg-brand-soft px-3 py-1.5 text-2xs font-bold text-brand-strong"
        >
          <UiAppIcon name="sparkles" :size="14" />
          {{ t('footer.design') }}
        </p>
        <h1 class="mt-4 max-w-[18ch] text-3xl font-black leading-[1.15] tracking-tight text-ink sm:text-5xl">
          {{ t('about.title') }}
        </h1>
        <p class="mt-4 max-w-[52ch] text-base leading-relaxed text-muted sm:text-lg">{{ t('about.lead') }}</p>

        <dl class="mt-8 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4">
          <div v-for="item in numbers" :key="item.label">
            <dd class="text-2xl font-black tabular-nums text-ink sm:text-3xl">{{ item.value }}</dd>
            <dt class="mt-0.5 text-2xs font-semibold text-subtle">{{ item.label }}</dt>
          </div>
        </dl>
      </div>

      <UiAppImage
        name="rooftop"
        crop="tall"
        :alt="ja ? 'گروهی از آدم‌ها در غروب روی بام' : 'A group of people on a rooftop at dusk'"
        rounded="leaf"
        eager
        sizes="(max-width: 1024px) 92vw, 520px"
        class="mx-auto max-h-[30rem] w-full max-w-md"
      />
    </section>

    <!-- Why -->
    <section class="page-container mt-12 border-t border-subtle-line pt-10" aria-labelledby="why-heading">
      <div class="grid gap-8 lg:grid-cols-[0.6fr_1fr]">
        <h2 id="why-heading" class="max-w-[14ch] text-2xl font-extrabold leading-tight text-ink sm:text-3xl">
          {{ t('about.whyTitle') }}
        </h2>
        <p class="max-w-[62ch] text-base leading-relaxed text-muted sm:text-lg">{{ t('about.whyBody') }}</p>
      </div>
    </section>

    <!-- Principles: numbers + lines, no boxes. -->
    <section class="page-container mt-12" aria-labelledby="principles-heading">
      <h2 id="principles-heading" class="text-2xl font-extrabold text-ink sm:text-3xl">
        {{ t('about.principlesTitle') }}
      </h2>
      <ol class="mt-6 grid gap-6 sm:grid-cols-3">
        <li v-for="(principle, index) in principles" :key="principle" class="border-t-2 border-ink pt-4">
          <p class="text-2xs font-black tabular-nums text-brand-strong">
            {{ formatNumber(index + 1, locale as 'fa' | 'en') }}
          </p>
          <h3 class="mt-1 text-lg font-bold text-ink">{{ t(`about.principles.${principle}.title`) }}</h3>
          <p class="mt-1.5 text-sm leading-relaxed text-muted">{{ t(`about.principles.${principle}.body`) }}</p>
        </li>
      </ol>
    </section>

    <!-- Scope: honest, and it links somewhere real. -->
    <section class="page-container mt-12">
      <div
        class="grid gap-6 rounded-2xl bg-surface-warm p-6 ring-1 ring-amber-500/15 sm:p-8 lg:grid-cols-[1fr_auto] lg:items-center"
      >
        <div>
          <h2 class="flex items-center gap-2 text-lg font-extrabold text-ink">
            <UiAppIcon name="info" :size="19" class="text-cat-craft" />
            {{ t('about.scopeTitle') }}
          </h2>
          <p class="mt-2 max-w-[64ch] text-sm leading-relaxed text-muted">{{ t('about.scopeBody') }}</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <UiAppButton :to="localePath('/design')" variant="secondary" class="rounded-pill">{{
            t('footer.design')
          }}</UiAppButton>
          <UiAppButton :to="localePath('/help')" class="rounded-pill" :icon-end="isRtl ? 'arrow-left' : 'arrow-right'">
            {{ t('nav.help') }}
          </UiAppButton>
        </div>
      </div>
    </section>
  </div>
</template>
