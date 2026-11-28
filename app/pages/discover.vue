<script setup lang="ts">
// Discovery — the page that has to feel like a product, not a form.
//
// Layout differs by breakpoint on purpose:
//   * mobile: a sticky search, a chip rail, and one column of large cards
//   * desktop: the same filters on the inline side, results in a mixed mosaic —
//     the first card spans two rows, so scanning starts at one clear focal point
//
// Filtering is real: it reads and writes the URL query, so a filtered view is
// linkable, survives reload, and the back button behaves.

import { demoEvents } from '~/data/events'
import { categories } from '~/config/categories'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const router = useRouter()
const ja = computed(() => locale.value === 'fa')

useSeoMeta({
  title: () => t('meta.discover.title'),
  description: () => t('meta.discover.description'),
})

// ---------------------------------------------------------------- state ----
const queryFromUrl = () => {
  const value = route.query
  return {
    q: typeof value.q === 'string' ? value.q : '',
    city: typeof value.city === 'string' ? value.city : '',
    category: typeof value.category === 'string' ? value.category : '',
    when: typeof value.when === 'string' ? value.when : '',
    price: typeof value.price === 'string' ? value.price : '',
    format: typeof value.format === 'string' ? value.format : '',
    sort: typeof value.sort === 'string' ? value.sort : 'soonest',
  }
}

const filters = reactive(queryFromUrl())

/** Keep the URL honest without growing the history on every keystroke. */
function syncUrl(replace = true) {
  const query: Record<string, string> = {}
  for (const [key, value] of Object.entries(filters)) {
    if (value && !(key === 'sort' && value === 'soonest')) query[key] = value
  }
  const target = { path: localePath('/discover'), query }
  return replace ? router.replace(target) : router.push(target)
}

let debounce: ReturnType<typeof setTimeout> | undefined
watch(
  () => filters.q,
  () => {
    clearTimeout(debounce)
    debounce = setTimeout(() => void writeUrl(), 350)
  },
)

// --------------------------------------------------------------- options ---
const cityOptions = computed(() => [
  { value: '', label: t('discover.anyCity') },
  { value: 'tehran', label: ja.value ? 'تهران' : 'Tehran' },
  { value: 'isfahan', label: ja.value ? 'اصفهان' : 'Isfahan' },
  { value: 'shiraz', label: ja.value ? 'شیراز' : 'Shiraz' },
  { value: 'tabriz', label: ja.value ? 'تبریز' : 'Tabriz' },
])

const categoryChips = computed(() => [
  { value: '', label: t('common.all'), icon: 'grid' as const },
  ...categories.map((category) => ({
    value: category.id,
    label: t(category.labelKey),
    icon: category.icon,
    category: category.id,
  })),
])

const whenChips = computed(() => [
  { value: '', label: t('discover.anyTime') },
  { value: 'week', label: t('discover.thisWeek') },
  { value: 'month', label: t('discover.thisMonth') },
])

const priceChips = computed(() => [
  { value: '', label: t('discover.anyPrice') },
  { value: 'free', label: t('discover.freeOnly') },
  { value: 'paid', label: t('discover.paidOnly') },
])

const formatChips = computed(() => [
  { value: '', label: t('discover.anyFormat') },
  { value: 'in-person', label: t('common.inPerson') },
  { value: 'online', label: t('common.online') },
])

const sortOptions = computed(() => [
  { value: 'soonest', label: t('discover.sortSoonest') },
  { value: 'popular', label: t('discover.sortPopular') },
  { value: 'newest', label: t('discover.sortNewest') },
])

const filtersOpen = ref(false)
const activeCount = computed(
  () => [filters.city, filters.when, filters.price, filters.format, filters.category].filter(Boolean).length,
)

// --------------------------------------------------------------- results ---
const results = computed(() => {
  const base = new Date('2026-11-28T00:00:00.000Z').getTime()
  const week = base + 7 * 86_400_000
  const month = base + 30 * 86_400_000
  const needle = filters.q.trim().toLowerCase()

  const filtered = demoEvents.filter((event) => {
    if (needle) {
      const haystack =
        `${event.title.fa} ${event.title.en} ${event.summary.fa} ${event.summary.en} ${event.city.fa} ${event.city.en} ${event.venue.fa} ${event.venue.en}`.toLowerCase()
      if (!haystack.includes(needle)) return false
    }
    if (filters.city && event.cityId !== filters.city) return false
    if (filters.category && event.category !== filters.category) return false
    if (filters.format && event.format !== filters.format) return false
    if (filters.price && event.price !== filters.price) return false
    const start = new Date(event.startsAt).getTime()
    if (filters.when === 'week' && start > week) return false
    if (filters.when === 'month' && start > month) return false
    return true
  })

  return filtered.sort((a, b) => {
    if (filters.sort === 'popular') return b.registered / b.capacity - a.registered / a.capacity
    if (filters.sort === 'newest') return b.startsAt.localeCompare(a.startsAt)
    return a.startsAt.localeCompare(b.startsAt)
  })
})

// The URL may arrive with filters already chosen (links from the homepage), so the
// reactive filters are the single source of truth and the URL follows them. Query
// changes that came from this page are ignored, which avoids a write/read loop.
let writingUrl = false
async function writeUrl() {
  writingUrl = true
  try {
    await syncUrl()
  } finally {
    await nextTick()
    writingUrl = false
  }
}

watch(
  () => [filters.city, filters.category, filters.when, filters.price, filters.format, filters.sort],
  () => void writeUrl(),
)

watch(
  () => route.query,
  () => {
    if (writingUrl) return
    Object.assign(filters, queryFromUrl())
  },
)

function reset() {
  Object.assign(filters, { q: '', city: '', category: '', when: '', price: '', format: '', sort: 'soonest' })
  void writeUrl()
}

// ---------------------------------------------------------------- loading --
// Results are rendered on the server (they are the point of the page), so the HTML
// is complete before hydration. The skeleton is used only while a filter change is
// being applied, which is a real, if brief, state.
const pending = ref(false)
let pendingTimer: ReturnType<typeof setTimeout> | undefined
watch(
  () => [filters.q, filters.city, filters.category, filters.when, filters.price, filters.format, filters.sort],
  () => {
    pending.value = true
    clearTimeout(pendingTimer)
    pendingTimer = setTimeout(() => {
      pending.value = false
    }, 180)
  },
)
onBeforeUnmount(() => clearTimeout(pendingTimer))

const resultLabel = computed(() =>
  t('discover.results', { count: formatNumber(results.value.length, locale.value as 'fa' | 'en') }),
)
</script>

<template>
  <div class="pb-4">
    <!-- ------------------------------------------------------------ header -->
    <section class="border-b border-subtle-line bg-raised/60">
      <div class="page-container pb-5 pt-8 sm:pb-6 sm:pt-10">
        <div class="flex flex-wrap items-end justify-between gap-4">
          <div class="max-w-2xl">
            <h1 class="text-3xl font-black leading-tight tracking-tight text-ink sm:text-4xl">
              {{ t('discover.title') }}
            </h1>
            <p class="mt-2 text-sm text-muted sm:text-base">{{ t('discover.lead') }}</p>
          </div>
          <p
            class="hidden items-center gap-2 rounded-pill bg-raised px-3.5 py-1.5 text-xs font-bold text-ink ring-1 ring-subtle-line sm:flex"
          >
            <UiAppIcon name="trending" :size="15" class="text-brand-strong" />
            {{ resultLabel }}
          </p>
        </div>

        <!-- Search stays reachable while scrolling on mobile. -->
        <form class="sticky top-[var(--layout-header)] z-20 mt-5 sm:static" role="search" @submit.prevent="syncUrl()">
          <label for="discover-search" class="sr-only">{{ t('common.search') }}</label>
          <div
            class="flex items-center gap-2 rounded-pill bg-raised p-1.5 shadow-1 ring-1 ring-subtle-line focus-within:ring-2 focus-within:ring-[var(--accent-ring)]"
          >
            <UiAppIcon name="search" :size="19" class="ms-3 shrink-0 text-subtle" />
            <input
              id="discover-search"
              v-model="filters.q"
              type="search"
              :placeholder="t('discover.searchPlaceholder')"
              class="h-10 min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-subtle focus:outline-none"
            />
            <button
              v-if="filters.q"
              type="button"
              class="grid size-9 shrink-0 place-items-center rounded-pill text-subtle hover:bg-sunken hover:text-ink"
              :aria-label="t('common.clear')"
              @click="filters.q = ''"
            >
              <UiAppIcon name="close" :size="16" />
            </button>
            <button
              type="button"
              class="flex h-10 shrink-0 items-center gap-1.5 rounded-pill bg-sunken px-3 text-xs font-bold text-ink lg:hidden"
              :aria-expanded="filtersOpen"
              aria-controls="discover-filters"
              @click="filtersOpen = !filtersOpen"
            >
              <UiAppIcon name="filter" :size="16" />
              {{ t('discover.filters') }}
              <span
                v-if="activeCount"
                class="grid size-5 place-items-center rounded-pill bg-brand-strong text-2xs font-bold text-white"
              >
                {{ formatNumber(activeCount, locale as 'fa' | 'en') }}
              </span>
            </button>
          </div>
        </form>

        <!-- Category chips: the fastest way to narrow, always visible. -->
        <div class="mt-4">
          <UiAppFilterChips v-model="filters.category" :options="categoryChips" :label="t('discover.categoryLabel')" />
        </div>
      </div>
    </section>

    <div class="page-container mt-6 grid gap-8 lg:grid-cols-[17rem_1fr] lg:items-start">
      <!-- ------------------------------------------------------- filters -->
      <aside
        id="discover-filters"
        class="lg:sticky lg:top-[calc(var(--layout-header)+1rem)]"
        :class="filtersOpen ? 'block' : 'hidden lg:block'"
      >
        <div class="rounded-lg bg-raised p-4 ring-1 ring-subtle-line/70 lg:p-5">
          <div class="flex items-center justify-between gap-2">
            <h2 class="flex items-center gap-2 text-sm font-extrabold text-ink">
              <UiAppIcon name="sliders" :size="17" />
              {{ t('discover.filters') }}
            </h2>
            <button
              v-if="activeCount || filters.q"
              type="button"
              class="text-xs font-semibold text-link hover:underline"
              @click="reset"
            >
              {{ t('discover.clear') }}
            </button>
          </div>

          <div class="mt-4 flex flex-col gap-5">
            <UiAppSelect v-model="filters.city" :label="t('discover.cityLabel')" :options="cityOptions" />

            <fieldset>
              <legend class="mb-2 text-xs font-semibold text-ink">{{ t('discover.whenLabel') }}</legend>
              <UiAppFilterChips
                v-model="filters.when"
                :options="whenChips"
                :label="t('discover.whenLabel')"
                :scrollable="false"
              />
            </fieldset>

            <fieldset>
              <legend class="mb-2 text-xs font-semibold text-ink">{{ t('discover.priceLabel') }}</legend>
              <UiAppFilterChips
                v-model="filters.price"
                :options="priceChips"
                :label="t('discover.priceLabel')"
                :scrollable="false"
              />
            </fieldset>

            <fieldset>
              <legend class="mb-2 text-xs font-semibold text-ink">{{ t('discover.formatLabel') }}</legend>
              <UiAppFilterChips
                v-model="filters.format"
                :options="formatChips"
                :label="t('discover.formatLabel')"
                :scrollable="false"
              />
            </fieldset>

            <!-- A small taste-making panel: not a filter, but useful and human. -->
            <div class="rounded-md bg-brand-soft p-3.5">
              <p class="flex items-center gap-1.5 text-xs font-extrabold text-brand-strong">
                <UiAppIcon name="sparkles" :size="15" />
                {{ t('home.weeklyTitle') }}
              </p>
              <p class="mt-1 text-2xs leading-relaxed text-brand-strong/80">{{ t('home.weeklyBody') }}</p>
            </div>
          </div>
        </div>
      </aside>

      <!-- ------------------------------------------------------- results -->
      <section aria-live="polite" :aria-busy="pending">
        <div class="mb-4 flex items-center justify-between gap-3">
          <p class="text-sm text-muted">
            <span class="font-bold text-ink">{{ resultLabel }}</span>
            <span v-if="filters.q"> {{ t('discover.resultsFor', { query: filters.q }) }}</span>
          </p>
          <div class="flex items-center gap-2">
            <span class="hidden text-xs text-subtle sm:inline">{{ t('discover.sortLabel') }}</span>
            <UiAppSelect
              v-model="filters.sort"
              :label="t('discover.sortLabel')"
              :options="sortOptions"
              class="min-w-[9rem]"
              hide-label
            />
          </div>
        </div>

        <!-- Loading: real skeletons shaped like the cards they replace, plus the
             shared ring so the wait is visible before the skeletons paint. -->
        <p v-if="pending" class="mb-3 inline-flex items-center gap-2 text-xs font-medium text-muted">
          <UiAppLoader :size="15" />
          {{ t('common.loading') }}
        </p>
        <div v-if="pending" class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <div v-for="index in 6" :key="index" class="overflow-hidden rounded-lg bg-raised ring-1 ring-subtle-line/70">
            <div class="skeleton-shimmer aspect-[4/3] w-full" />
            <div class="flex flex-col gap-2 p-4">
              <UiAppSkeleton width="40%" height="0.7rem" />
              <UiAppSkeleton :lines="2" height="0.9rem" />
            </div>
          </div>
        </div>

        <!-- Empty -->
        <UiAppEmptyState
          v-else-if="results.length === 0"
          icon="search"
          :title="t('discover.emptyTitle')"
          :body="t('discover.emptyBody')"
        >
          <UiAppButton variant="secondary" :icon="'filter'" @click="reset">{{ t('discover.emptyReset') }}</UiAppButton>
        </UiAppEmptyState>

        <!-- Results: a mosaic. The first card is larger, which gives the page a
             focal point instead of a uniform grid. -->
        <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <UiAppEventCard
            v-for="(event, index) in results"
            :key="event.id"
            :event="event"
            variant="portrait"
            :eager="index === 0"
            :class="index === 0 ? 'sm:col-span-2 xl:col-span-1 xl:row-span-2' : ''"
          />
        </div>

        <!-- A closing note keeps the sample-data honesty in the product surface. -->
        <p class="mt-8 flex items-start gap-2 rounded-md bg-sunken p-3 text-xs text-muted">
          <UiAppIcon name="info" :size="16" class="mt-0.5 shrink-0" />
          {{ t('home.emptyBody') }}
        </p>
      </section>
    </div>
  </div>
</template>
