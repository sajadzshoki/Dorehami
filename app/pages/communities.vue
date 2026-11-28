<script setup lang="ts">
// Communities — a directory with a featured community at the top and a grid of
// circular marks below. Each community has its own identity (monogram or photo),
// so the page reads as a set of groups rather than a set of cards.
import { demoCommunities, demoEvents } from '~/data/events'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const { isRtl } = useDirection()
const ja = computed(() => locale.value === 'fa')

useSeoMeta({
  title: () => t('meta.communities.title'),
  description: () => t('meta.communities.description'),
})

const local = (text: { fa: string; en: string }) => (ja.value ? text.fa : text.en)

const query = ref('')
const city = ref('')
const sort = ref<'members' | 'events'>('members')

const cityOptions = computed(() => [
  { value: '', label: t('communities.allCities') },
  { value: 'tehran', label: ja.value ? 'تهران' : 'Tehran' },
  { value: 'isfahan', label: ja.value ? 'اصفهان' : 'Isfahan' },
  { value: 'tabriz', label: ja.value ? 'تبریز' : 'Tabriz' },
])

/** Demo communities carry a localized city; compare against the localized name. */
const cityName = (id: string) =>
  id === 'tehran'
    ? ja.value
      ? 'تهران'
      : 'Tehran'
    : id === 'isfahan'
      ? ja.value
        ? 'اصفهان'
        : 'Isfahan'
      : ja.value
        ? 'تبریز'
        : 'Tabriz'

const filtered = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return demoCommunities
    .filter((community) => {
      if (needle) {
        const haystack =
          `${community.name.fa} ${community.name.en} ${community.tagline.fa} ${community.tagline.en}`.toLowerCase()
        if (!haystack.includes(needle)) return false
      }
      if (city.value && local(community.city) !== cityName(city.value)) return false
      return true
    })
    .sort((a, b) => (sort.value === 'members' ? b.members - a.members : b.eventsCount - a.eventsCount))
})

function resetAll() {
  query.value = ''
  city.value = ''
}

const featured = computed(() => [...demoCommunities].sort((a, b) => b.members - a.members)[0]!)
const featuredEvents = computed(() => demoEvents.filter((event) => event.communityId === featured.value.id).slice(0, 2))
</script>

<template>
  <div class="pb-6">
    <!-- Header: title, live count, and a compact search/filter bar. -->
    <section class="border-b border-subtle-line bg-raised/60">
      <div class="page-container pb-6 pt-8 sm:pt-10">
        <div class="flex flex-wrap items-end justify-between gap-4">
          <div class="max-w-2xl">
            <h1 class="text-3xl font-black leading-tight tracking-tight text-ink sm:text-4xl">
              {{ t('communities.title') }}
            </h1>
            <p class="mt-2 text-sm text-muted sm:text-base">{{ t('communities.lead') }}</p>
          </div>
          <p
            class="flex items-center gap-2 rounded-pill bg-raised px-3.5 py-1.5 text-xs font-bold text-ink ring-1 ring-subtle-line"
          >
            <UiAppIcon name="communities" :size="15" class="text-brand-strong" />
            {{ formatNumber(demoCommunities.length, locale as 'fa' | 'en') }}
          </p>
        </div>

        <div class="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div class="flex-1">
            <label for="community-search" class="sr-only">{{ t('communities.searchPlaceholder') }}</label>
            <div
              class="flex items-center gap-2 rounded-pill bg-raised p-1.5 shadow-1 ring-1 ring-subtle-line focus-within:ring-2 focus-within:ring-[var(--accent-ring)]"
            >
              <UiAppIcon name="search" :size="19" class="ms-3 shrink-0 text-subtle" />
              <input
                id="community-search"
                v-model="query"
                type="search"
                :placeholder="t('communities.searchPlaceholder')"
                class="h-10 min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-subtle focus:outline-none"
              />
              <button
                v-if="query"
                type="button"
                class="grid size-9 place-items-center rounded-pill text-subtle hover:bg-sunken hover:text-ink"
                :aria-label="t('common.clear')"
                @click="query = ''"
              >
                <UiAppIcon name="close" :size="16" />
              </button>
            </div>
          </div>
          <div class="flex gap-2">
            <UiAppSelect
              v-model="city"
              :label="t('discover.cityLabel')"
              :options="cityOptions"
              hide-label
              class="min-w-[9rem]"
            />
            <div class="flex rounded-pill bg-raised p-1 ring-1 ring-subtle-line">
              <button
                type="button"
                class="rounded-pill px-3 py-1.5 text-2xs font-bold transition-colors"
                :class="sort === 'members' ? 'bg-ink text-canvas' : 'text-muted hover:text-ink'"
                :aria-pressed="sort === 'members'"
                @click="sort = 'members'"
              >
                {{ t('communities.sortMembers') }}
              </button>
              <button
                type="button"
                class="rounded-pill px-3 py-1.5 text-2xs font-bold transition-colors"
                :class="sort === 'events' ? 'bg-ink text-canvas' : 'text-muted hover:text-ink'"
                :aria-pressed="sort === 'events'"
                @click="sort = 'events'"
              >
                {{ t('communities.sortEvents') }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Featured community: a wide editorial block, not a card in the grid. -->
    <section class="page-container mt-8" aria-labelledby="featured-community">
      <div class="grid overflow-hidden rounded-2xl bg-ink text-canvas lg:grid-cols-[1fr_1.15fr]">
        <div class="flex flex-col justify-center gap-4 p-6 sm:p-9">
          <p
            class="flex items-center gap-1.5 text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-brand-300"
          >
            <UiAppIcon name="sparkles" :size="14" />
            {{ t('communities.featuredTitle') }}
          </p>
          <div class="flex items-center gap-3">
            <UiAppCommunityMark :community="featured" variant="bare" size="lg" />
          </div>
          <div>
            <p class="text-xl font-extrabold text-canvas">{{ local(featured.name) }}</p>
            <p class="mt-1 max-w-[40ch] text-sm leading-relaxed text-canvas/75">{{ local(featured.tagline) }}</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <UiAppButton
              :to="localePath(`/communities/${featured.id}`)"
              class="rounded-pill"
              :icon-end="isRtl ? 'arrow-left' : 'arrow-right'"
            >
              {{ t('communities.viewCta') }}
            </UiAppButton>
            <span
              class="inline-flex items-center gap-1.5 rounded-pill bg-canvas/10 px-3 py-2 text-xs font-semibold text-canvas"
            >
              <UiAppIcon name="communities" :size="15" />
              {{ t('communities.members', { count: formatNumber(featured.members, locale as 'fa' | 'en') }) }}
            </span>
          </div>
        </div>

        <div class="grid gap-2 p-3" :class="featuredEvents.length > 1 ? 'grid-cols-2' : 'grid-cols-1'">
          <NuxtLink
            v-for="(event, index) in featuredEvents"
            :key="event.id"
            :to="localePath(`/events/${event.id}`)"
            class="group relative overflow-hidden rounded-lg"
            :class="index === 0 && featuredEvents.length > 1 ? 'col-span-2' : ''"
          >
            <UiAppImage
              :name="event.image.name"
              :crop="index === 0 ? 'wide' : 'card'"
              :alt="local(event.image.alt)"
              rounded="md"
              scrim
              zoom
              :sizes="index === 0 ? '(max-width: 1024px) 92vw, 520px' : '(max-width: 1024px) 45vw, 250px'"
              :class="index === 0 ? 'opacity-90' : 'opacity-85'"
            />
            <div class="absolute inset-x-0 bottom-0 p-3">
              <p class="line-clamp-1 text-sm font-bold text-white">{{ local(event.title) }}</p>
              <p class="text-2xs text-white/75">{{ relativeDayLabel(event.startsAt, locale as 'fa' | 'en', t) }}</p>
            </div>
          </NuxtLink>
        </div>
      </div>
    </section>

    <!-- Directory grid: circular marks, four across on desktop. -->
    <section class="page-container mt-10" aria-labelledby="all-communities">
      <h2 id="all-communities" class="sr-only">{{ t('communities.title') }}</h2>

      <p class="mb-4 text-sm text-muted">
        <span class="font-bold text-ink">{{ formatNumber(filtered.length, locale as 'fa' | 'en') }}</span>
        <span v-if="query"> {{ t('discover.resultsFor', { query }) }}</span>
      </p>

      <UiAppEmptyState
        v-if="filtered.length === 0"
        icon="communities"
        :title="t('communities.emptyTitle')"
        :body="t('communities.emptyBody')"
      >
        <UiAppButton variant="secondary" @click="resetAll">{{ t('communities.emptyReset') }}</UiAppButton>
      </UiAppEmptyState>

      <ul v-else class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <li v-for="community in filtered" :key="community.id">
          <UiAppCommunityMark :community="community" />
        </li>
      </ul>
    </section>

    <!-- A closing prompt: real, it links to the how-to page. -->
    <section class="page-container mt-14">
      <div class="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-brand-soft p-6 sm:p-8">
        <div class="max-w-lg">
          <h2 class="text-xl font-extrabold text-ink sm:text-2xl">{{ t('home.communityTitle') }}</h2>
          <p class="mt-1.5 text-sm text-muted">{{ t('home.communityBody') }}</p>
        </div>
        <UiAppButton :to="localePath('/help')" class="rounded-pill" :icon-end="isRtl ? 'arrow-left' : 'arrow-right'">
          {{ t('home.editorialCta') }}
        </UiAppButton>
      </div>
    </section>
  </div>
</template>
