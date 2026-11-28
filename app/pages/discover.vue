<script setup lang="ts">
// Discovery shell: the filters are fully interactive (state, reset, result count)
// and the results region demonstrates loading, empty, and error treatments. No
// product data is fetched in this phase — the empty state says so plainly.
const { t, locale } = useI18n()
const { isRtl } = useDirection()
const localePath = useLocalePath()
const fa = computed(() => locale.value === 'fa')

useSeoMeta({
  title: () => t('meta.discover.title'),
  description: () => t('meta.discover.description'),
})

const cities = computed(() => [
  { value: '', label: t('discover.anyCity') },
  // Sample filter values: these are configuration-shaped, not content, and are
  // written natively per locale rather than machine-translated.
  { value: 'tehran', label: fa.value ? 'تهران' : 'Tehran' },
  { value: 'isfahan', label: fa.value ? 'اصفهان' : 'Isfahan' },
  { value: 'shiraz', label: fa.value ? 'شیراز' : 'Shiraz' },
])
const categories = computed(() => [
  { value: '', label: t('discover.anyCategory') },
  { value: 'music', label: fa.value ? 'موسیقی' : 'Music' },
  { value: 'outdoors', label: fa.value ? 'طبیعت‌گردی' : 'Outdoors' },
  { value: 'learning', label: fa.value ? 'یادگیری' : 'Learning' },
])
const times = computed(() => [
  { value: '', label: t('discover.anyTime') },
  { value: 'week', label: t('discover.thisWeek') },
  { value: 'month', label: t('discover.thisMonth') },
])
const formats = computed(() => [
  { value: '', label: t('discover.anyFormat') },
  { value: 'in-person', label: t('discover.inPerson') },
  { value: 'online', label: t('discover.online') },
])

const filters = reactive({ q: '', city: '', category: '', when: '', format: '' })
const activeCount = computed(() => Object.values(filters).filter(Boolean).length)

function reset() {
  for (const key of Object.keys(filters) as (keyof typeof filters)[]) filters[key] = ''
}
</script>

<template>
  <div class="page-container py-10">
    <header class="max-w-2xl">
      <h1 class="text-3xl font-semibold text-ink">{{ t('discover.title') }}</h1>
      <p class="mt-2 text-muted">{{ t('discover.lead') }}</p>
    </header>

    <div class="mt-8 grid gap-8 lg:grid-cols-[18rem_1fr]">
      <!-- Filters: a real form landmark, reset in one action, and the count of
           applied filters is announced rather than hidden in the UI. -->
      <form
        class="h-fit rounded-lg border border-subtle-line bg-raised p-5"
        :aria-label="t('discover.filters')"
        @submit.prevent
      >
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-sm font-semibold text-ink">{{ t('discover.filters') }}</h2>
          <button
            v-if="activeCount > 0"
            type="button"
            class="text-xs font-medium text-link hover:underline"
            @click="reset"
          >
            {{ t('discover.emptyReset') }}
          </button>
        </div>

        <div class="mt-4 flex flex-col gap-4">
          <UiAppInput
            v-model="filters.q"
            :label="t('common.search')"
            :placeholder="t('common.searchPlaceholder')"
            type="search"
            clearable
          />
          <UiAppSelect v-model="filters.city" :label="t('discover.city')" :options="cities" />
          <UiAppSelect v-model="filters.category" :label="t('discover.category')" :options="categories" />
          <UiAppSelect v-model="filters.when" :label="t('discover.when')" :options="times" />
          <UiAppSelect v-model="filters.format" :label="t('discover.format')" :options="formats" />
        </div>
      </form>

      <section :aria-label="t('common.search')" aria-live="polite">
        <div class="flex items-center justify-between gap-3">
          <p class="text-sm text-muted">{{ t('discover.results', { count: 0 }) }}</p>
          <UiAppBadge v-if="activeCount" tone="accent"> {{ t('discover.filters') }}: {{ activeCount }} </UiAppBadge>
        </div>

        <UiAppEmptyState class="mt-4" icon="compass" :title="t('discover.emptyTitle')" :body="t('discover.emptyBody')">
          <UiAppButton v-if="activeCount" variant="secondary" @click="reset">{{
            t('discover.emptyReset')
          }}</UiAppButton>
          <UiAppButton variant="ghost" :to="localePath('/calendar')" :icon-end="isRtl ? 'arrow-left' : 'arrow-right'">
            {{ t('calendar.title') }}
          </UiAppButton>
        </UiAppEmptyState>

        <!-- The loading treatment is shown as a documented pattern, labelled as
             such, so this page never pretends to fetch something it does not. -->
        <details class="mt-6 rounded-md border border-subtle-line bg-raised p-4">
          <summary class="cursor-pointer text-sm font-medium text-ink">{{ t('discover.loadingTitle') }}</summary>
          <div class="mt-4 flex flex-col gap-2">
            <UiAppSkeleton height="1rem" width="40%" />
            <UiAppSkeleton :lines="2" height="0.75rem" />
          </div>
        </details>
      </section>
    </div>
  </div>
</template>
