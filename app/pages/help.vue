<script setup lang="ts">
// Help — questions on one side, a sticky "still stuck" panel on the other.
// Built on native <details>/<summary>: keyboard-operable, announced correctly,
// searchable by the browser's own find-in-page, and it works without JavaScript.
const { t } = useI18n()
const localePath = useLocalePath()
const { isRtl } = useDirection()

useSeoMeta({
  title: () => t('meta.help.title'),
  description: () => t('meta.help.description'),
})

const questions = ['account', 'when', 'privacy', 'language', 'host', 'contact'] as const
</script>

<template>
  <div class="pb-10">
    <section class="border-b border-subtle-line bg-raised/60">
      <div class="page-container pb-7 pt-9 sm:pt-12">
        <div class="max-w-2xl">
          <p
            class="flex items-center gap-1.5 text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-brand-strong"
          >
            <UiAppIcon name="info" :size="14" />
            {{ t('nav.help') }}
          </p>
          <h1 class="mt-2 text-3xl font-black leading-tight tracking-tight text-ink sm:text-4xl">
            {{ t('help.title') }}
          </h1>
          <p class="mt-2 text-sm text-muted sm:text-base">{{ t('help.lead') }}</p>
        </div>
      </div>
    </section>

    <div class="page-container mt-8 grid gap-8 lg:grid-cols-[1fr_19rem] lg:items-start">
      <section aria-labelledby="faq-heading">
        <h2 id="faq-heading" class="sr-only">{{ t('help.title') }}</h2>
        <div class="flex flex-col gap-2.5">
          <details
            v-for="(question, index) in questions"
            :key="question"
            class="group rounded-lg bg-raised px-4 py-1 ring-1 ring-subtle-line/70 transition-shadow open:shadow-1 sm:px-5"
            :open="index === 0"
          >
            <summary
              class="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-sm font-bold text-ink sm:text-base"
            >
              {{ t(`help.faq.${question}.q`) }}
              <span
                class="grid size-7 shrink-0 place-items-center rounded-pill bg-sunken text-muted transition-transform duration-200 group-open:rotate-180"
              >
                <UiAppIcon name="chevron-down" :size="16" />
              </span>
            </summary>
            <p class="border-t border-subtle-line/70 py-3.5 text-sm leading-relaxed text-muted">
              {{ t(`help.faq.${question}.a`) }}
            </p>
          </details>
        </div>
      </section>

      <aside class="lg:sticky lg:top-[calc(var(--layout-header)+1rem)]">
        <div class="rounded-xl bg-surface-warm p-5 ring-1 ring-amber-500/15">
          <span class="grid size-11 place-items-center rounded-md bg-raised text-cat-craft shadow-1">
            <UiAppIcon name="community" :size="22" />
          </span>
          <h2 class="mt-3 text-base font-extrabold text-ink">{{ t('help.stillNeedHelp') }}</h2>
          <p class="mt-1 text-sm leading-relaxed text-muted">{{ t('help.stillNeedHelpBody') }}</p>
          <UiAppButton
            :to="localePath('/discover')"
            variant="secondary"
            size="sm"
            class="mt-4 rounded-pill"
            :icon-end="isRtl ? 'arrow-left' : 'arrow-right'"
          >
            {{ t('home.searchButton') }}
          </UiAppButton>
        </div>

        <div class="mt-4 rounded-xl bg-ink p-5 text-canvas">
          <p class="text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-brand-300">
            {{ t('footer.design') }}
          </p>
          <p class="mt-1.5 text-sm leading-relaxed text-canvas/80">{{ t('design.categoriesLead') }}</p>
          <NuxtLink
            :to="localePath('/design')"
            class="mt-3 inline-flex items-center gap-1 text-sm font-bold text-brand-300 hover:underline"
          >
            {{ t('footer.design') }}
            <UiAppIcon :name="isRtl ? 'arrow-left' : 'arrow-right'" :size="15" />
          </NuxtLink>
        </div>
      </aside>
    </div>
  </div>
</template>
