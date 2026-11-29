<script setup lang="ts">
// Community discovery over the real API. Filters live in the URL, so a filtered
// view is shareable and the first HTML already contains results.
import type { CommunityListResponse, CommunitySummary } from '~/types/communities'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const router = useRouter()
const requestFetch = useRequestFetch()
const { authenticated } = useSession()
const ja = computed(() => locale.value === 'fa')

useSeoMeta({
  title: () => t('meta.communities.title'),
  description: () => t('meta.communities.description'),
})

const filters = reactive({
  q: typeof route.query.q === 'string' ? route.query.q : '',
  city: typeof route.query.city === 'string' ? route.query.city : '',
  category: typeof route.query.category === 'string' ? route.query.category : '',
  sort: (typeof route.query.sort === 'string' ? route.query.sort : 'active') as 'active' | 'newest' | 'popular',
  page: Number(route.query.page) > 0 ? Number(route.query.page) : 1,
})

const apiQuery = computed(() => {
  const query: Record<string, string | number> = { pageSize: 24, page: filters.page, sort: filters.sort }
  if (filters.q.trim()) query.q = filters.q.trim()
  if (filters.city) query.city = filters.city
  if (filters.category) query.category = filters.category
  return query
})

const { data, status } = await useAsyncData(
  'communities',
  () => requestFetch<CommunityListResponse>('/api/v1/communities', { query: apiQuery.value }),
  { watch: [apiQuery] },
)
const catalog = await useAsyncData('catalog', () =>
  requestFetch<{
    data: {
      cities: { slug: string; nameFa: string; nameEn: string }[]
      categories: { slug: string; nameFa: string; nameEn: string }[]
    }
  }>('/api/v1/catalog'),
)

const items = computed<CommunitySummary[]>(() => data.value?.data.items ?? [])
const total = computed(() => data.value?.data.total ?? 0)
const hasMore = computed(() => data.value?.data.hasMore ?? false)
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / 24)))
const pending = computed(() => status.value === 'pending')
const cityOptions = computed(() => [
  { value: '', label: t('communities.allCities') },
  ...(catalog.data.value?.data.cities ?? []).map((city) => ({
    value: city.slug,
    label: ja.value ? city.nameFa : city.nameEn,
  })),
])
const categoryOptions = computed(() => [
  { value: '', label: t('discover.allCategories') },
  ...(catalog.data.value?.data.categories ?? []).map((category) => ({
    value: category.slug,
    label: ja.value ? category.nameFa : category.nameEn,
  })),
])

function syncUrl(replace = true) {
  const query: Record<string, string> = {}
  if (filters.q.trim()) query.q = filters.q.trim()
  if (filters.city) query.city = filters.city
  if (filters.category) query.category = filters.category
  if (filters.sort !== 'active') query.sort = filters.sort
  if (filters.page > 1) query.page = String(filters.page)
  const target = { path: localePath('/communities'), query }
  return replace ? router.replace(target) : router.push(target)
}

let debounce: ReturnType<typeof setTimeout> | undefined
watch(
  () => filters.q,
  () => {
    clearTimeout(debounce)
    debounce = setTimeout(() => {
      filters.page = 1
      void syncUrl()
    }, 350)
  },
)
watch(
  () => [filters.city, filters.category, filters.sort],
  () => {
    filters.page = 1
    void syncUrl()
  },
)
watch(
  () => route.query,
  () => {
    filters.q = typeof route.query.q === 'string' ? route.query.q : ''
    filters.city = typeof route.query.city === 'string' ? route.query.city : ''
    filters.category = typeof route.query.category === 'string' ? route.query.category : ''
    filters.sort = (typeof route.query.sort === 'string' ? route.query.sort : 'active') as typeof filters.sort
    filters.page = Number(route.query.page) > 0 ? Number(route.query.page) : 1
  },
)

function resetAll() {
  filters.q = ''
  filters.city = ''
  filters.category = ''
  filters.sort = 'active'
  filters.page = 1
  void syncUrl()
}
function goPage(delta: number) {
  filters.page = Math.max(1, filters.page + delta)
  void syncUrl()
}
function cityName(community: CommunitySummary) {
  return community.city ? (ja.value ? community.city.nameFa : community.city.nameEn) : ''
}
function membershipLabel(community: CommunitySummary) {
  if (community.viewer.membership === 'active') return t('community.joinedCta')
  if (community.viewer.membership === 'pending') return t('community.pending')
  return ''
}
</script>

<template>
  <div class="pb-10">
    <section class="border-b border-subtle-line bg-raised/60">
      <div class="page-container pb-6 pt-8 sm:pt-10">
        <div class="flex flex-wrap items-end justify-between gap-4">
          <div class="max-w-2xl">
            <h1 class="text-3xl font-black leading-tight tracking-tight text-ink sm:text-4xl">
              {{ t('communities.title') }}
            </h1>
            <p class="mt-2 text-sm text-muted sm:text-base">{{ t('communities.lead') }}</p>
          </div>
          <UiAppButton :to="localePath('/communities/new')" icon="plus" class="rounded-pill">
            {{ t('communities.createCta') }}
          </UiAppButton>
        </div>

        <div class="mt-5 grid gap-3 sm:grid-cols-[1fr_10rem_10rem]">
          <UiAppInput
            v-model="filters.q"
            type="search"
            :label="t('communities.searchPlaceholder')"
            :placeholder="t('communities.searchPlaceholder')"
            clearable
          />
          <UiAppSelect v-model="filters.city" :label="t('discover.cityLabel')" :options="cityOptions" />
          <UiAppSelect v-model="filters.category" :label="t('discover.categoryLabel')" :options="categoryOptions" />
        </div>
        <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p class="text-xs font-semibold text-muted">
            {{ t('communities.resultCount', { count: formatNumber(total, locale as 'fa' | 'en') }) }}
          </p>
          <div class="flex rounded-pill bg-raised p-1 ring-1 ring-subtle-line">
            <button
              v-for="option in ['active', 'popular', 'newest'] as const"
              :key="option"
              type="button"
              class="rounded-pill px-3 py-1.5 text-2xs font-bold transition-colors"
              :class="filters.sort === option ? 'bg-ink text-canvas' : 'text-muted hover:text-ink'"
              :aria-pressed="filters.sort === option"
              @click="filters.sort = option"
            >
              {{ t(`discover.sortLabels.${option}`) }}
            </button>
          </div>
        </div>
      </div>
    </section>

    <section class="page-container mt-8">
      <div v-if="pending" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <UiAppSkeleton v-for="index in 6" :key="index" class="h-48 rounded-xl" />
      </div>
      <UiAppEmptyState
        v-else-if="items.length === 0"
        icon="communities"
        :title="t('communities.emptyTitle')"
        :body="t('communities.emptyBody')"
      >
        <UiAppButton variant="secondary" @click="resetAll">{{ t('communities.emptyReset') }}</UiAppButton>
      </UiAppEmptyState>
      <ul v-else class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <li v-for="community in items" :key="community.id">
          <NuxtLink
            :to="localePath(`/communities/${community.slug}`)"
            class="group flex h-full flex-col overflow-hidden rounded-xl bg-raised ring-1 ring-subtle-line transition-shadow hover:shadow-2"
          >
            <div class="relative h-28 bg-brand-soft">
              <img
                v-if="community.coverMediaId"
                :src="`/api/v1/media/${community.coverMediaId}/content`"
                :alt="community.name"
                class="size-full object-cover"
                loading="lazy"
              />
              <span
                v-else
                class="grid size-full place-items-center text-3xl font-black text-brand-strong"
                aria-hidden="true"
              >
                {{ community.name.trim().charAt(0) }}
              </span>
            </div>
            <div class="flex flex-1 flex-col p-4">
              <div class="flex flex-wrap items-center gap-1.5">
                <span
                  v-for="category in community.categories"
                  :key="category"
                  class="rounded-pill bg-sunken px-2 py-0.5 text-2xs font-semibold text-muted"
                >
                  {{ t(`category.${category}`) }}
                </span>
                <span
                  v-if="membershipLabel(community)"
                  class="rounded-pill bg-brand-soft px-2 py-0.5 text-2xs font-bold text-brand-strong"
                >
                  {{ membershipLabel(community) }}
                </span>
              </div>
              <h2 class="mt-2 text-lg font-extrabold text-ink group-hover:text-brand-strong">
                {{ community.name }}
              </h2>
              <p class="mt-1 line-clamp-3 flex-1 text-sm text-muted">{{ community.summary }}</p>
              <div class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs font-semibold text-subtle">
                <span>{{
                  t('communities.members', { count: formatNumber(community.memberCount, locale as 'fa' | 'en') })
                }}</span>
                <span>{{
                  t('communities.events', { count: formatNumber(community.upcomingEventCount, locale as 'fa' | 'en') })
                }}</span>
                <span v-if="cityName(community)">{{ cityName(community) }}</span>
              </div>
            </div>
          </NuxtLink>
        </li>
      </ul>
      <nav v-if="total > 24" class="mt-6 flex items-center justify-between gap-3" :aria-label="t('discover.pages')">
        <UiAppButton variant="secondary" size="sm" :disabled="filters.page <= 1 || pending" @click="goPage(-1)">
          {{ t('common.previous') }}
        </UiAppButton>
        <span class="text-xs font-semibold text-muted">
          {{
            t('discover.pageOf', {
              page: formatNumber(filters.page, locale as 'fa' | 'en'),
              pages: formatNumber(pageCount, locale as 'fa' | 'en'),
            })
          }}
        </span>
        <UiAppButton variant="secondary" size="sm" :disabled="!hasMore || pending" @click="goPage(1)">
          {{ t('common.next') }}
        </UiAppButton>
      </nav>
    </section>

    <section v-if="!authenticated" class="page-container mt-10">
      <div class="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-brand-soft p-6">
        <p class="max-w-lg text-sm text-muted">{{ t('communities.lead') }}</p>
        <UiAppButton :to="localePath('/login')" variant="secondary">{{ t('auth.loginCta') }}</UiAppButton>
      </div>
    </section>
  </div>
</template>
