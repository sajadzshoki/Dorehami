<script setup lang="ts">
const { t } = useI18n()
const localePath = useLocalePath()
const { message } = useBrand()
const { isRtl } = useDirection()

useSeoMeta({
  title: () => t('meta.home.title'),
  description: () => t('meta.home.description'),
  ogTitle: () => t('meta.home.title'),
  ogDescription: () => t('meta.home.description'),
})

const pillars = ['discover', 'people', 'trust'] as const
const steps = ['one', 'two', 'three'] as const
</script>

<template>
  <div>
    <!-- Hero: one clear promise, two real destinations. No stock imagery and no
         decorative blobs — the type and the warm surface carry the page. -->
    <section class="border-b border-subtle-line bg-canvas">
      <div class="page-container grid gap-10 py-16 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:py-24">
        <div class="max-w-2xl">
          <p class="inline-flex items-center gap-2 rounded-pill bg-accent-soft px-3 py-1 text-xs font-medium text-link">
            <UiAppIcon name="sparkles" :size="14" />
            {{ t('home.eyebrow') }}
          </p>
          <h1 class="mt-4 text-4xl font-semibold text-ink sm:text-[length:var(--text-display)] sm:leading-[1.1]">
            {{ t('home.title') }}
          </h1>
          <p class="mt-4 max-w-[52ch] text-lg text-muted">{{ t('home.lead') }}</p>
          <div class="mt-8 flex flex-wrap items-center gap-3">
            <UiAppButton size="lg" :to="localePath('/discover')" :icon-end="isRtl ? 'arrow-left' : 'arrow-right'">
              {{ t('home.primaryCta') }}
            </UiAppButton>
            <UiAppButton size="lg" variant="secondary" :to="localePath('/calendar')">
              {{ t('home.secondaryCta') }}
            </UiAppButton>
          </div>
          <p class="mt-4 text-sm text-subtle">{{ t('home.heroNote') }}</p>
        </div>

        <!-- A real, working piece of the product instead of an illustration: the
             month card links to the calendar page. -->
        <div class="rounded-lg border border-subtle-line bg-raised p-6 shadow-1">
          <div class="flex items-start justify-between gap-4">
            <div>
              <p class="text-xs font-semibold uppercase tracking-[var(--tracking-wide)] text-subtle">
                {{ t('calendar.title') }}
              </p>
              <p class="mt-1 text-lg font-semibold text-ink">{{ message }}</p>
            </div>
            <span class="grid size-10 place-items-center rounded-pill bg-brand-tint text-brand">
              <UiAppIcon name="calendar" :size="20" />
            </span>
          </div>
          <ul class="mt-6 flex flex-col gap-3">
            <li v-for="step in steps" :key="step" class="flex items-start gap-3">
              <span
                class="mt-0.5 grid size-6 shrink-0 place-items-center rounded-pill bg-sunken text-xs font-semibold text-muted"
              >
                {{ step === 'one' ? '۱' : step === 'two' ? '۲' : '۳' }}
              </span>
              <div>
                <p class="text-sm font-medium text-ink">{{ t(`home.steps.${step}.title`) }}</p>
                <p class="text-xs text-subtle">{{ t(`home.steps.${step}.body`) }}</p>
              </div>
            </li>
          </ul>
          <UiAppButton
            variant="ghost"
            size="sm"
            class="mt-4 px-0"
            :to="localePath('/discover')"
            :icon-end="isRtl ? 'arrow-left' : 'arrow-right'"
          >
            {{ t('home.liveCta') }}
          </UiAppButton>
        </div>
      </div>
    </section>

    <!-- Pillars -->
    <section class="page-container py-14">
      <h2 class="text-2xl font-semibold text-ink">{{ t('home.pillarsTitle') }}</h2>
      <div class="mt-6 grid gap-6 sm:grid-cols-3">
        <div v-for="pillar in pillars" :key="pillar">
          <span class="grid size-10 place-items-center rounded-md bg-accent-soft text-link">
            <UiAppIcon :name="pillar === 'discover' ? 'compass' : pillar === 'people' ? 'users' : 'check'" :size="20" />
          </span>
          <h3 class="mt-3 text-base font-semibold text-ink">{{ t(`home.pillars.${pillar}.title`) }}</h3>
          <p class="mt-1 text-sm text-muted">{{ t(`home.pillars.${pillar}.body`) }}</p>
        </div>
      </div>
    </section>

    <!-- Honest empty state: the product has no events yet, and says so. -->
    <section class="page-container pb-16">
      <div class="rounded-lg border border-subtle-line bg-raised p-6 sm:p-8">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div class="max-w-[55ch]">
            <h2 class="text-xl font-semibold text-ink">{{ t('home.liveTitle') }}</h2>
            <p class="mt-1 text-sm text-muted">{{ t('home.liveBody') }}</p>
          </div>
          <UiAppButton variant="secondary" :to="localePath('/discover')">{{ t('home.liveCta') }}</UiAppButton>
        </div>
      </div>
    </section>
  </div>
</template>
