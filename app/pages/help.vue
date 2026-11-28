<script setup lang="ts">
// FAQ built on native <details>/<summary>: keyboard-operable, announced correctly,
// searchable by the browser's own find-in-page, and it works without JavaScript.
const { t } = useI18n()

useSeoMeta({
  title: () => t('meta.help.title'),
  description: () => t('meta.help.description'),
})

const questions = ['account', 'when', 'privacy', 'language', 'contact'] as const
</script>

<template>
  <div class="page-container py-12">
    <header class="max-w-[60ch]">
      <h1 class="text-3xl font-semibold text-ink">{{ t('help.title') }}</h1>
      <p class="mt-2 text-muted">{{ t('help.lead') }}</p>
    </header>

    <div class="mt-8 max-w-[70ch] divide-y divide-subtle-line rounded-lg border border-subtle-line bg-raised">
      <details v-for="(question, index) in questions" :key="question" class="group px-5 py-4" :open="index === 0">
        <summary
          class="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-medium text-ink"
        >
          {{ t(`help.faq.${question}.q`) }}
          <UiAppIcon
            name="chevron-down"
            :size="18"
            class="shrink-0 text-subtle transition-transform duration-[var(--duration-fast)] group-open:rotate-180"
          />
        </summary>
        <p class="mt-2 text-sm text-muted">{{ t(`help.faq.${question}.a`) }}</p>
      </details>
    </div>

    <div class="mt-8 max-w-[70ch] rounded-md border border-subtle-line bg-accent-soft p-5">
      <h2 class="text-sm font-semibold text-ink">{{ t('help.stillNeedHelp') }}</h2>
      <p class="mt-1 text-sm text-secondary">{{ t('help.stillNeedHelpBody') }}</p>
    </div>
  </div>
</template>
