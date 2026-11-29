<script setup lang="ts">
// Discovery over the real API.
//
// The URL is the single source of truth for filters: every control writes the
// query and every query change refetches on the server. That keeps a filtered
// view linkable, reloadable and shareable, and means the first HTML contains the
// results (SEO-AND-PERFORMANCE §3) instead of an empty shell.
import { categories } from '~/config/categories'
import { toEventCard } from '~/utils/event-view'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const router = useRouter()
const requestFetch = useRequestFetch()
const ja = computed(() => locale.value === 'fa')

useSeoMeta({
  title: () => t('meta.discover.title'),
  description: () => t('meta.discover.description'),
})

// ---------------------------------------------------------------- state ----
const filters = reactive({
  q: typeof route.query.q === 'string' ? route.query.q : '',
  city: typeof route.query.city === 'string' ? route.query.city : '',
  category: typeof route.query.category === 'string' ? route.query.category : '',
  when: typeof route.query.when === 'string' ? route.query.when : '',
  format: typeof route.query.format === 'string' ? route.query.format : '',
  sort: typeof route.query.sort === 'string' ? route.query.sort : 'soonest',
  page: Number(route.query.page) > 0 ? Number(route.query.page) : 1,
})

/** `YYYY-MM-DD` for today + offset in the product timezone (Asia/Tehran). */
function localDate(offsetDays: number): string {
  const date = new Date(Date.now() + offsetDays * 86_400_000)
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

const apiQuery = computed(() => {
  const query: Record<string, string | number> = { pageSize: 12, page: filters.page }
  if (filters.q.trim()) query.q = filters.q.trim()
  if (filters.city) query.city = filters.city
  if (filters.category) query.category = filters.category
  if (filters.format) query.format = filters.format === 'in-person' ? 'in_person' : filters.format
  if (filters.sort !== 'soonest') query.sort = filters.sort
  if (filters.when === 'week') {
    query.from = localDate(0)
    query.to = localDate(7)
  }
  if (filters.when === 'month') {
    query.from = localDate(0)
    query.to = localDate(30)
  }
  return query
})

const { data, status } = await useAsyncData(
  'discover',
  () =>
    requestFetch<{
      data: { items: Parameters<typeof toEventCard>[0][]; total: number; hasMore: boolean }
    }>('/api/v1/events', { query: apiQuery.value }),
  { watch: [apiQuery] },
)

const catalog = await useAsyncData('catalog', () =>
  requestFetch<{ data: { cities: { slug: string; nameFa: string; nameEn: string }[] } }>('/api/v1/catalog'),
)

const results = computed(() =>
  (data.value?.data.items ?? [])
    .map((event) => toEventCard(event))
    .filter((event): event is NonNullable<typeof event> => Boolean(event)),
)
const total = computed(() => data.value?.data.total ?? 0)
const hasMore = computed(() => data.value?.data.hasMore ?? false)
const pending = computed(() => status.value === 'pending')

// --------------------------------------------------------------- filters ---
function syncUrl(replace = true) {
  const query: Record<string, string> = {}
  if (filters.q.trim()) query.q = filters.q.trim()
  if (filters.city) query.city = filters.city
  if (filters.category) query.category = filters.category
  if (filters.when) query.when = filters.when
  if (filters.format) query.format = filters.format
  if (filters.sort !== 'soonest') query.sort = filters.sort
  if (filters.page > 1) query.page = String(filters.page)
  const target = { path: localePath('/discover'), query }
  return replace ? router.replace(target) : router.push(target)
}

let debounce: ReturnType<typeof setTimeout> | undefined
watch(
  () => filters.q,
  () => {
    clearTimeout(debounce)
    debounce = setTimeout(() => void syncUrl(), 350)
  },
)

watch(
  () => [filters.city, filters.category, filters.when, filters.format, filters.sort],
  () => {
    filters.page = 1
    void syncUrl()
  },
)

watch(
  () => route.query,
  () => {
    // Back/forward: adopt the URL rather than fighting it.
    filters.q = typeof route.query.q === 'string' ? route.query.q : ''
    filters.city = typeof route.query.city === 'string' ? route.query.city : ''
    filters.category = typeof route.query.category === 'string' ? route.query.category : ''
    filters.when = typeof route.query.when === 'string' ? route.query.when : ''
    filters.format = typeof route.query.format === 'string' ? route.query.format : ''
    filters.sort = typeof route.query.sort === 'string' ? route.query.sort : 'soonest'
    filters.page = Number(route.query.page) > 0 ? Number(route.query.page) : 1
  },
)

const cityOptions = computed(() => [
  { value: '', label: t('discover.anyCity') },
  ...(catalog.data.value?.data.cities ?? []).map((city) => ({
    value: city.slug,
    label: ja.value ? city.nameFa : city.nameEn,
  })),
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
  () => [filters.city, filters.when, filters.format, filters.category].filter(Boolean).length,
)

const resultLabel = computed(() =>
  t('discover.results', { count: formatNumber(total.value, locale.value as 'fa' | 'en') }),
)

function reset() {
  Object.assign(filters, { q: '', city: '', category: '', when: '', format: '', sort: 'soonest', page: 1 })
  void syncUrl()
}

function goPage(delta: number) {
  filters.page = Math.max(1, filters.page + delta)
  void syncUrl(false)
}

onBeforeUnmount(() => clearTimeout(debounce))
</script>

<template>
  <div class="pb-4">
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
              class="h-10 min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-subtle focus:outline-none sm:text-sm"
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
                class="grid size-5 place-items-center rounded-pill bg-brand-strong text-2xs font-bold text-brand-on"
              >
                {{ formatNumber(activeCount, locale as 'fa' | 'en') }}
              </span>
            </button>
          </div>
        </form>

        <div class="mt-4">
          <UiAppFilterChips v-model="filters.category" :options="categoryChips" :label="t('discover.categoryLabel')" />
        </div>
      </div>
    </section>

    <div class="page-container mt-6 grid gap-8 lg:grid-cols-[17rem_1fr] lg:items-start">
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
              <legend class="mb-2 text-xs font-semibold text-ink">{{ t('discover.formatLabel') }}</legend>
              <UiAppFilterChips
                v-model="filters.format"
                :options="formatChips"
                :label="t('discover.formatLabel')"
                :scrollable="false"
              />
            </fieldset>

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

        <UiAppEmptyState
          v-else-if="results.length === 0"
          icon="search"
          :title="t('discover.emptyTitle')"
          :body="t('discover.emptyBody')"
        >
          <UiAppButton variant="secondary" icon="filter" @click="reset">{{ t('discover.emptyReset') }}</UiAppButton>
        </UiAppEmptyState>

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

        <nav v-if="total > 12" class="mt-6 flex items-center justify-between gap-3" :aria-label="t('discover.pages')">
          <UiAppButton variant="secondary" size="sm" :disabled="filters.page <= 1 || pending" @click="goPage(-1)">
            {{ t('common.previous') }}
          </UiAppButton>
          <p class="text-xs text-muted">
            {{
              t('discover.pageOf', {
                page: formatNumber(filters.page, locale as 'fa' | 'en'),
                pages: formatNumber(Math.max(1, Math.ceil(total / 12)), locale as 'fa' | 'en'),
              })
            }}
          </p>
          <UiAppButton variant="secondary" size="sm" :disabled="!hasMore || pending" @click="goPage(1)">
            {{ t('common.next') }}
          </UiAppButton>
        </nav>
      </section>
    </div>
  </div>
</template>
