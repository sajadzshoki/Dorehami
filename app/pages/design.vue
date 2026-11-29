<script setup lang="ts">
// Living design guide. Every component on this page is the real component, not a
// screenshot: if a token or a variant breaks, this page shows it. Controls are
// functional (dialog opens, toasts fire, tabs switch) — nothing here is a mock.
import { demoCommunities, demoEvents } from '~/data/events'
import { categories } from '~/config/categories'

const { t, locale } = useI18n()
const localePath = useLocalePath()

useSeoMeta({
  title: () => t('meta.design.title'),
  description: () => t('meta.design.description'),
})

const activeLocale = computed(() => (locale.value === 'fa' ? 'fa' : 'en'))

const colorGroups = [
  {
    title: 'brand',
    swatches: [
      { token: '--brand', label: 'brand (#ff3030)' },
      { token: '--accent', label: 'accent (AA fill)' },
      { token: '--brand-soft', label: 'soft' },
      { token: '--brand-tint', label: 'tint' },
    ],
  },
  {
    title: 'surface',
    swatches: [
      { token: '--surface-canvas', label: 'canvas' },
      { token: '--surface-raised', label: 'raised' },
      { token: '--surface-sunken', label: 'sunken' },
      { token: '--surface-warm', label: 'warm' },
    ],
  },
  {
    title: 'text',
    swatches: [
      { token: '--text-primary', label: 'primary' },
      { token: '--text-secondary', label: 'secondary' },
      { token: '--text-muted', label: 'muted' },
      { token: '--text-link', label: 'link' },
    ],
  },
  {
    title: 'status',
    swatches: [
      { token: '--success', label: 'success' },
      { token: '--warning', label: 'warning' },
      { token: '--danger', label: 'danger' },
      { token: '--info', label: 'info' },
    ],
  },
]

const typeScale = [
  { token: '--text-display', sample: 'home.heroTitle' },
  { token: '--text-3xl', sample: 'about.title' },
  { token: '--text-xl', sample: 'design.buttonsTitle' },
  { token: '--text-base', sample: 'home.heroBody' },
  { token: '--text-sm', sample: 'about.whyBody' },
]

const spaces = ['--space-2', '--space-3', '--space-4', '--space-6', '--space-8', '--space-12']
const radii = ['--radius-sm', '--radius-md', '--radius-lg', '--radius-xl', '--radius-pill']

const dialogOpen = ref(false)
const tab = ref('upcoming')
const inputValue = ref('')
const selectValue = ref('')
const selectOptions = computed(() => [
  { value: '', label: t('ui.select.placeholder') },
  { value: 'a', label: t('common.all') },
])

const tabs = computed(() => [
  { id: 'upcoming', label: t('ui.tabs.upcoming') },
  { id: 'past', label: t('ui.tabs.past') },
  { id: 'saved', label: t('ui.tabs.saved') },
])

const dropdownItems = computed(() => [
  { id: 'edit', label: t('ui.dropdown.edit'), icon: 'sparkles' as const },
  { id: 'duplicate', label: t('ui.dropdown.duplicate'), icon: 'calendar' as const },
  { id: 'delete', label: t('ui.dropdown.delete'), icon: 'close' as const, danger: true },
])

// The page renders the real components against the real demo content, so the guide
// cannot drift from the product.
const sampleEvent = demoEvents[0]!
const sampleCommunity = demoCommunities[0]!

const { show } = useAppToast()

function notify() {
  show(t('ui.toast.saved'), { tone: 'success' })
}
</script>

<template>
  <div class="page-container py-12">
    <header class="max-w-[64ch]">
      <p
        class="inline-flex items-center gap-1.5 rounded-pill bg-brand-soft px-3 py-1.5 text-2xs font-bold text-brand-strong"
      >
        <span class="size-2 rounded-pill bg-brand" aria-hidden="true" />
        #ff3030
      </p>
      <h1 class="mt-3 text-3xl font-black leading-tight tracking-tight text-ink sm:text-4xl">
        {{ t('design.title') }}
      </h1>
      <p class="mt-2 text-sm text-muted sm:text-base">{{ t('design.lead') }}</p>
      <p class="mt-3 text-sm text-subtle">
        {{ t('design.colorsLead') }} —
        <NuxtLink :to="localePath('/about')" class="text-link">{{ t('nav.about') }}</NuxtLink>
      </p>
    </header>

    <!-- Colour ------------------------------------------------------------ -->
    <section class="mt-12" :aria-labelledby="'design-colors'">
      <h2 id="design-colors" class="text-xl font-extrabold text-ink">{{ t('design.colorsTitle') }}</h2>
      <div class="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div
          v-for="group in colorGroups"
          :key="group.title"
          class="rounded-lg bg-raised p-4 ring-1 ring-subtle-line/70"
        >
          <h3 class="text-xs font-semibold uppercase tracking-[var(--tracking-wide)] text-subtle">{{ group.title }}</h3>
          <ul class="mt-3 flex flex-col gap-2">
            <li v-for="swatch in group.swatches" :key="swatch.token" class="flex items-center gap-3">
              <span
                class="size-9 shrink-0 rounded-sm ring-1 ring-subtle-line"
                :style="{ background: `var(${swatch.token})` }"
                aria-hidden="true"
              />
              <code class="text-xs text-muted">{{ swatch.token }}</code>
            </li>
          </ul>
        </div>
      </div>
    </section>

    <!-- Brand colour ------------------------------------------------------ -->
    <section class="mt-10" aria-labelledby="design-brand">
      <h2 id="design-brand" class="text-xl font-extrabold text-ink">{{ t('design.brandTitle') }}</h2>
      <p class="mt-1.5 max-w-[62ch] text-sm text-muted">{{ t('design.brandLead') }}</p>
      <div class="mt-4 grid gap-3 sm:grid-cols-[1.2fr_1fr]">
        <div class="flex items-center justify-between gap-4 rounded-xl bg-brand p-5 text-brand-on">
          <div>
            <p class="text-2xs font-bold uppercase tracking-[var(--tracking-wide)] opacity-80">--brand</p>
            <p class="mt-1 text-lg font-extrabold">#ff3030</p>
          </div>
          <UiAppIcon name="flame" :size="40" class="opacity-80" />
        </div>
        <div class="flex items-center justify-between gap-4 rounded-xl bg-accent p-5 text-on-accent">
          <div>
            <p class="text-2xs font-bold uppercase tracking-[var(--tracking-wide)] opacity-80">--accent</p>
            <p class="mt-1 text-lg font-extrabold">#c81e1e</p>
          </div>
          <span class="rounded-pill bg-brand-on/15 px-2.5 py-1 text-2xs font-bold">AA 5.74:1</span>
        </div>
      </div>
    </section>

    <!-- Categories -------------------------------------------------------- -->
    <section class="mt-10" aria-labelledby="design-categories">
      <h2 id="design-categories" class="text-xl font-extrabold text-ink">{{ t('design.categoriesTitle') }}</h2>
      <p class="mt-1.5 max-w-[62ch] text-sm text-muted">{{ t('design.categoriesLead') }}</p>
      <ul class="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <li
          v-for="category in categories"
          :key="category.id"
          class="rounded-lg p-3.5 ring-1 ring-inset ring-ink/5"
          :class="category.bg"
        >
          <UiAppIcon :name="category.icon" :size="20" :class="category.fg" />
          <p class="mt-2 text-sm font-bold text-ink">{{ t(category.labelKey) }}</p>
          <p class="text-2xs text-muted">{{ t(category.descriptionKey) }}</p>
        </li>
      </ul>
    </section>

    <!-- Cards ------------------------------------------------------------- -->
    <section class="mt-10" aria-labelledby="design-cards">
      <h2 id="design-cards" class="text-xl font-extrabold text-ink">{{ t('design.cardsTitle') }}</h2>
      <p class="mt-1.5 max-w-[62ch] text-sm text-muted">{{ t('design.cardsLead') }}</p>
      <div class="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.2fr]">
        <UiAppEventCard :event="sampleEvent" variant="portrait" />
        <UiAppEventCard :event="sampleEvent" variant="compact" />
        <div class="flex flex-col gap-3 rounded-xl bg-raised p-4 ring-1 ring-subtle-line/70">
          <div class="flex items-center gap-3">
            <UiAppDateBadge :date="sampleEvent.startsAt" tone="soft" />
            <UiAppDateBadge :date="sampleEvent.startsAt" tone="paper" />
            <UiAppDateBadge :date="sampleEvent.startsAt" tone="ink" />
          </div>
          <div class="flex flex-wrap gap-1.5">
            <UiAppCategoryChip :category="sampleEvent.category" />
            <UiAppBadge tone="success" dot>{{ t('ui.badge.new') }}</UiAppBadge>
            <UiAppBadge tone="warning">{{ t('ui.badge.soon') }}</UiAppBadge>
          </div>
          <div class="mt-auto flex items-center gap-2">
            <UiAppCommunityMark :community="sampleCommunity" variant="bare" />
            <UiAppAvatar :name="'سارا احمدی'" size="sm" />
            <UiAppAvatar :name="'Negar Shafiei'" size="sm" />
          </div>
        </div>
      </div>
    </section>

    <!-- Motion ------------------------------------------------------------ -->
    <section class="mt-10" aria-labelledby="design-motion">
      <h2 id="design-motion" class="text-xl font-extrabold text-ink">{{ t('design.motionTitle') }}</h2>
      <p class="mt-1.5 max-w-[62ch] text-sm text-muted">{{ t('design.motionLead') }}</p>
      <div class="mt-4 flex flex-wrap gap-2 text-2xs font-semibold text-muted">
        <code class="rounded-pill bg-sunken px-2.5 py-1">--duration-fast 120ms</code>
        <code class="rounded-pill bg-sunken px-2.5 py-1">--duration-base 180ms</code>
        <code class="rounded-pill bg-sunken px-2.5 py-1">--duration-slow 280ms</code>
        <code class="rounded-pill bg-sunken px-2.5 py-1">--duration-slower 420ms</code>
        <code class="rounded-pill bg-sunken px-2.5 py-1">--ease-spring</code>
      </div>
    </section>

    <!-- Typography -------------------------------------------------------- -->
    <section class="mt-12" :aria-labelledby="'design-type'">
      <h2 id="design-type" class="text-xl font-extrabold text-ink">{{ t('design.typeTitle') }}</h2>
      <p class="mt-2 max-w-[60ch] text-sm text-muted">{{ t('design.typeLead') }}</p>
      <dl class="mt-4 divide-y divide-subtle-line rounded-lg bg-raised ring-1 ring-subtle-line/70">
        <div
          v-for="step in typeScale"
          :key="step.token"
          class="flex flex-wrap items-baseline gap-x-6 gap-y-1 px-5 py-3"
        >
          <dt class="w-32 shrink-0">
            <code class="text-xs text-subtle">{{ step.token }}</code>
          </dt>
          <dd class="font-semibold text-ink" :style="{ fontSize: `var(${step.token})` }">{{ t(step.sample) }}</dd>
        </div>
      </dl>
    </section>

    <!-- Spacing & radius -------------------------------------------------- -->
    <section class="mt-12" :aria-labelledby="'design-space'">
      <h2 id="design-space" class="text-xl font-extrabold text-ink">{{ t('design.spacingTitle') }}</h2>
      <div class="mt-4 grid gap-4 md:grid-cols-2">
        <div class="rounded-lg bg-raised p-4 ring-1 ring-subtle-line/70">
          <ul class="flex flex-col gap-2">
            <li v-for="token in spaces" :key="token" class="flex items-center gap-3">
              <code class="w-20 shrink-0 text-xs text-subtle">{{ token }}</code>
              <span class="h-2 rounded-pill bg-accent" :style="{ width: `var(${token})` }" aria-hidden="true" />
            </li>
          </ul>
        </div>
        <div class="rounded-lg bg-raised p-4 ring-1 ring-subtle-line/70">
          <ul class="flex flex-wrap items-end gap-4">
            <li v-for="token in radii" :key="token" class="flex flex-col items-center gap-2">
              <span
                class="size-14 border border-strong bg-sunken"
                :style="{ borderRadius: `var(${token})` }"
                aria-hidden="true"
              />
              <code class="text-2xs text-subtle">{{ token }}</code>
            </li>
          </ul>
        </div>
      </div>
    </section>

    <!-- Buttons ----------------------------------------------------------- -->
    <section class="mt-12" :aria-labelledby="'design-buttons'">
      <h2 id="design-buttons" class="text-xl font-extrabold text-ink">{{ t('design.buttonsTitle') }}</h2>
      <div class="mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-raised p-5 ring-1 ring-subtle-line/70">
        <UiAppButton>{{ t('ui.button.primary') }}</UiAppButton>
        <UiAppButton variant="secondary">{{ t('ui.button.secondary') }}</UiAppButton>
        <UiAppButton variant="ghost">{{ t('ui.button.ghost') }}</UiAppButton>
        <UiAppButton variant="danger">{{ t('ui.button.danger') }}</UiAppButton>
        <UiAppButton loading>{{ t('ui.button.loading') }}</UiAppButton>
        <UiAppButton disabled>{{ t('ui.button.primary') }}</UiAppButton>
        <UiAppButton size="sm" icon="search">{{ t('common.search') }}</UiAppButton>
      </div>
    </section>

    <!-- Inputs ------------------------------------------------------------ -->
    <section class="mt-12" :aria-labelledby="'design-inputs'">
      <h2 id="design-inputs" class="text-xl font-extrabold text-ink">{{ t('design.inputsTitle') }}</h2>
      <div class="mt-4 grid gap-5 rounded-lg bg-raised p-5 ring-1 ring-subtle-line/70 sm:grid-cols-2">
        <UiAppInput
          v-model="inputValue"
          :label="t('ui.input.label')"
          :placeholder="t('ui.input.placeholder')"
          :hint="t('ui.input.hint')"
          clearable
        />
        <UiAppInput
          :model-value="'not-an-email'"
          :label="t('ui.input.errorLabel')"
          :placeholder="t('ui.input.errorPlaceholder')"
          :error="t('ui.input.error')"
        />
        <UiAppSelect v-model="selectValue" :label="t('ui.select.label')" :options="selectOptions" />
        <div class="flex flex-col justify-end gap-2">
          <span class="text-sm font-medium text-ink">{{ t('ui.dropdown.label') }}</span>
          <UiAppDropdown :label="t('ui.dropdown.label')" :items="dropdownItems" />
        </div>
      </div>
    </section>

    <!-- Selection --------------------------------------------------------- -->
    <section class="mt-12" :aria-labelledby="'design-selection'">
      <h2 id="design-selection" class="text-xl font-extrabold text-ink">{{ t('design.selectionTitle') }}</h2>
      <div class="mt-4 grid gap-6 rounded-lg border border-subtle-line bg-raised p-5 lg:grid-cols-2">
        <div>
          <h3 class="text-sm font-semibold text-ink">{{ t('ui.tabs.label') }}</h3>
          <UiAppTabs v-model="tab" :items="tabs" :label="t('ui.tabs.label')" class="mt-3">
            <template #upcoming
              ><p class="text-sm text-muted">{{ t('ui.tabs.upcomingBody') }}</p></template
            >
            <template #past
              ><p class="text-sm text-muted">{{ t('ui.tabs.pastBody') }}</p></template
            >
            <template #saved
              ><p class="text-sm text-muted">{{ t('ui.tabs.savedBody') }}</p></template
            >
          </UiAppTabs>
        </div>
        <div>
          <h3 class="text-sm font-semibold text-ink">{{ t('ui.badge.new') }} / {{ t('ui.avatar.label') }}</h3>
          <div class="mt-3 flex flex-wrap items-center gap-2">
            <UiAppBadge tone="accent" dot>{{ t('ui.badge.new') }}</UiAppBadge>
            <UiAppBadge tone="warning">{{ t('ui.badge.soon') }}</UiAppBadge>
            <UiAppBadge tone="danger">{{ t('ui.badge.full') }}</UiAppBadge>
            <UiAppBadge tone="info">{{ t('ui.badge.online') }}</UiAppBadge>
            <UiAppBadge>{{ t('ui.badge.inPerson') }}</UiAppBadge>
          </div>
          <div class="mt-4 flex items-center gap-3">
            <UiAppAvatar name="Sara Ahmadi" size="lg" />
            <UiAppAvatar name="دورهمی" />
            <UiAppAvatar name="Ali" size="sm" />
          </div>
        </div>
      </div>
    </section>

    <!-- Feedback ---------------------------------------------------------- -->
    <section class="mt-12" :aria-labelledby="'design-feedback'">
      <h2 id="design-feedback" class="text-xl font-extrabold text-ink">{{ t('design.feedbackTitle') }}</h2>
      <div class="mt-4 grid gap-3 lg:grid-cols-2">
        <UiAppAlert tone="info" :title="t('ui.alert.infoTitle')" dismissible>{{ t('ui.alert.infoBody') }}</UiAppAlert>
        <UiAppAlert tone="success" :title="t('ui.alert.successTitle')">{{ t('ui.alert.successBody') }}</UiAppAlert>
        <UiAppAlert tone="warning" :title="t('ui.alert.warningTitle')">{{ t('ui.alert.warningBody') }}</UiAppAlert>
        <UiAppAlert tone="danger" :title="t('ui.alert.errorTitle')">{{ t('ui.alert.errorBody') }}</UiAppAlert>
      </div>
      <div class="mt-4 flex flex-wrap items-center gap-3">
        <UiAppButton variant="secondary" @click="notify">{{ t('ui.toast.show') }}</UiAppButton>
        <UiAppButton variant="secondary" @click="dialogOpen = true">{{ t('ui.dialog.trigger') }}</UiAppButton>
      </div>
    </section>

    <!-- States ------------------------------------------------------------ -->
    <section class="mt-12" :aria-labelledby="'design-states'">
      <h2 id="design-states" class="text-xl font-extrabold text-ink">{{ t('design.statesTitle') }}</h2>
      <div class="mt-4 grid gap-4 lg:grid-cols-2">
        <div class="rounded-lg border border-subtle-line bg-raised p-5">
          <h3 class="text-sm font-semibold text-ink">{{ t('ui.loading.title') }}</h3>
          <p class="mt-1 text-sm text-muted">{{ t('ui.loading.body') }}</p>
          <div class="mt-4 flex items-center gap-2 text-sm font-medium text-muted">
            <UiAppLoader :size="18" />
            {{ t('common.loading') }}
          </div>
          <div class="mt-4 flex flex-col gap-3">
            <UiAppSkeleton height="1.25rem" width="50%" />
            <UiAppSkeleton :lines="3" height="0.75rem" />
          </div>
        </div>
        <UiAppEmptyState :title="t('ui.empty.title')" :body="t('ui.empty.body')">
          <UiAppButton :to="localePath('/discover')">{{ t('ui.empty.action') }}</UiAppButton>
        </UiAppEmptyState>
      </div>
      <div class="mt-4">
        <UiAppErrorState
          :title="t('ui.error.title')"
          :body="t('ui.error.body')"
          :status="t('error.status', { status: 500 })"
        />
      </div>
    </section>

    <UiAppDialog v-model:open="dialogOpen" :title="t('ui.dialog.title')" :description="t('ui.dialog.body')">
      <p class="text-muted">{{ t('ui.dialog.body') }}</p>
      <template #footer>
        <UiAppButton variant="secondary" @click="dialogOpen = false">{{ t('common.cancel') }}</UiAppButton>
        <UiAppButton @click="dialogOpen = false">{{ t('common.confirm') }}</UiAppButton>
      </template>
    </UiAppDialog>

    <p class="mt-12 text-xs text-subtle">
      {{ t('design.typeLead') }} · <code>{{ activeLocale }}</code>
    </p>
  </div>
</template>
