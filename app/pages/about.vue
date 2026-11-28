<script setup lang="ts">
const { t } = useI18n()
const localePath = useLocalePath()

useSeoMeta({
  title: () => t('meta.about.title'),
  description: () => t('meta.about.description'),
})

const principles = ['honest', 'native', 'private'] as const
</script>

<template>
  <div class="page-container py-12">
    <header class="max-w-[60ch]">
      <h1 class="text-3xl font-semibold text-ink">{{ t('about.title') }}</h1>
      <p class="mt-3 text-lg text-muted">{{ t('about.lead') }}</p>
    </header>

    <div class="mt-10 grid gap-10 lg:grid-cols-[1.2fr_0.8fr]">
      <section class="max-w-[62ch]">
        <h2 class="text-xl font-semibold text-ink">{{ t('about.whyTitle') }}</h2>
        <p class="mt-2 text-muted">{{ t('about.whyBody') }}</p>

        <h2 class="mt-8 text-xl font-semibold text-ink">{{ t('about.principlesTitle') }}</h2>
        <dl class="mt-3 grid gap-4 sm:grid-cols-3">
          <div
            v-for="principle in principles"
            :key="principle"
            class="rounded-md border border-subtle-line bg-raised p-4"
          >
            <dt class="text-sm font-semibold text-ink">{{ t(`about.principles.${principle}.title`) }}</dt>
            <dd class="mt-1 text-sm text-muted">{{ t(`about.principles.${principle}.body`) }}</dd>
          </div>
        </dl>
      </section>

      <aside class="h-fit rounded-lg border border-subtle-line bg-accent-soft p-6">
        <h2 class="text-base font-semibold text-ink">{{ t('about.scopeTitle') }}</h2>
        <p class="mt-2 text-sm text-secondary">{{ t('about.scopeBody') }}</p>
        <UiAppButton class="mt-4" variant="secondary" :to="localePath('/design')">{{ t('footer.design') }}</UiAppButton>
      </aside>
    </div>
  </div>
</template>
