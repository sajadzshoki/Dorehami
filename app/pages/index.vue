<script setup lang="ts">
// Homepage — discovery first.
//
// The page is a sequence of different compositions, each answering a real question
// a visitor has:
//   1. Hero: what is this place, and what is on *today* (a photograph + a live card)
//   2. Featured: a large editorial pick plus a stacked rail of the next ones
//   3. Category strip: browse by interest, each with its own colour and icon
//   4. Soon rail: a horizontal sweep of upcoming events as compact rows
//   5. Online + communities: two different rhythms side by side
//   6. How it works: three steps, no cards
//   7. Closing: host-oriented editorial block on the warm surface
//
// No section repeats the previous one's layout, and no two events share a photo.
import type { EventSummary } from '~/types/events'
import { categories } from '~/config/categories'
import { toEventCard } from '~/utils/event-view'

const { t, locale } = useI18n()
const { categoryMeta } = useCategory()
const localePath = useLocalePath()
const { isRtl } = useDirection()
const requestFetch = useRequestFetch()
const ja = computed(() => locale.value === 'fa')

useSeoMeta({
  title: () => t('meta.home.title'),
  description: () => t('meta.home.description'),
  ogTitle: () => t('meta.home.title'),
  ogDescription: () => t('meta.home.description'),
})

const local = (text: { fa: string; en: string }) => (ja.value ? text.fa : text.en)

// Real, published, upcoming events. Nothing on this page is invented when the
// database is empty: the sections disappear and the empty copy explains why.
const { data } = await useAsyncData('home-events', () =>
  requestFetch<{ data: { items: EventSummary[]; total: number } }>('/api/v1/events', {
    query: { pageSize: 12, sort: 'soonest' },
  }),
)

const cards = computed(() =>
  (data.value?.data.items ?? [])
    .map((event) => toEventCard(event))
    .filter((event): event is NonNullable<typeof event> => Boolean(event)),
)
const totalEvents = computed(() => data.value?.data.total ?? 0)
const lead = computed(() => cards.value[0])
const secondary = computed(() => cards.value[1])
const runnersUp = computed(() => cards.value.slice(2, 5))
const shownIds = computed(() => new Set(cards.value.slice(0, 5).map((event) => event.id)))
const soon = computed(() => cards.value.filter((event) => !shownIds.value.has(event.id)).slice(0, 6))
const online = computed(() => cards.value.filter((event) => event.format === 'online' && !shownIds.value.has(event.id)))

// Organizers are derived from their real events; there is no separate fake list.
const organizers = computed(() => {
  const unique = new Map<string, { slug: string; displayName: string; count: number }>()
  for (const event of data.value?.data.items ?? []) {
    const existing = unique.get(event.organizer.slug)
    if (existing) existing.count += 1
    else unique.set(event.organizer.slug, { ...event.organizer, count: 1 })
  }
  return [...unique.values()].slice(0, 8)
})

const query = ref('')
function search() {
  navigateTo({ path: localePath('/discover'), query: query.value.trim() ? { q: query.value.trim() } : {} })
}

const quickFilters = [
  // Reuse the one category vocabulary instead of a second set of labels that can
  // drift from /discover and the rest of the product.
  { category: 'music' as const, labelKey: 'category.music' },
  { category: 'outdoors' as const, labelKey: 'category.outdoors' },
  { category: 'learning' as const, labelKey: 'category.learning' },
  { category: 'food' as const, labelKey: 'category.food' },
]

const steps = ['one', 'two', 'three'] as const
const soonRail = ref<{ scroll: (direction: 'prev' | 'next') => void } | null>(null)

const eventCount = computed(() => formatNumber(totalEvents.value, locale.value as 'fa' | 'en'))
const leadParts = computed(() =>
  lead.value ? formatEventDate(lead.value.startsAt, locale.value as 'fa' | 'en', lead.value.timeZone) : null,
)
const leadRelative = computed(() =>
  lead.value
    ? relativeDayLabel(lead.value.startsAt, locale.value as 'fa' | 'en', t, new Date(), lead.value.timeZone)
    : '',
)
</script>

<template>
  <div>
    <!-- ============================== HERO ============================== -->
    <section class="relative overflow-hidden border-b border-subtle-line bg-canvas">
      <div
        class="page-container grid gap-10 pb-12 pt-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-14 lg:pb-20 lg:pt-14"
      >
        <div class="min-w-0 max-w-xl">
          <p
            class="inline-flex items-center gap-2 rounded-pill bg-brand-soft px-3 py-1.5 text-xs font-bold text-brand-strong"
          >
            <span class="relative flex size-2">
              <span class="absolute inline-flex size-full animate-ping rounded-pill bg-brand opacity-60" />
              <span class="relative inline-flex size-2 rounded-pill bg-brand" />
            </span>
            {{ t('home.heroKicker') }}
          </p>

          <h1
            class="mt-5 text-[length:var(--text-4xl)] font-black leading-[1.12] tracking-tight text-ink sm:text-[length:var(--text-5xl)] lg:text-[length:var(--text-display)]"
          >
            {{ t('home.heroTitle') }}
          </h1>

          <p class="mt-4 max-w-[46ch] text-base text-muted sm:text-lg">{{ t('home.heroBody') }}</p>

          <!-- Search: the primary action, not a marketing button. -->
          <form class="mt-7 min-w-0" role="search" @submit.prevent="search">
            <label for="hero-search" class="sr-only">{{ t('home.searchLabel') }}</label>
            <div
              class="flex min-w-0 items-center gap-1 rounded-pill bg-raised p-1.5 shadow-2 ring-1 ring-subtle-line focus-within:ring-2 focus-within:ring-[var(--accent-ring)]"
            >
              <UiAppIcon name="search" :size="20" class="ms-3 shrink-0 text-subtle" />
              <input
                id="hero-search"
                v-model="query"
                type="search"
                :placeholder="t('discover.searchPlaceholder')"
                class="h-11 min-w-0 flex-1 bg-transparent px-2 text-base text-ink placeholder:text-subtle focus:outline-none"
              />
              <UiAppButton type="submit" size="md" class="shrink-0 rounded-pill px-5">
                {{ t('home.searchButton') }}
              </UiAppButton>
            </div>
          </form>

          <!-- Quick categories: real links into a filtered discovery view. -->
          <div class="mt-5">
            <p class="text-2xs font-semibold uppercase tracking-[var(--tracking-wide)] text-subtle">
              {{ t('home.quickFilters.label') }}
            </p>
            <ul class="mt-2 flex flex-wrap gap-2">
              <li v-for="entry in quickFilters" :key="entry.category">
                <NuxtLink
                  :to="{ path: localePath('/discover'), query: { category: entry.category } }"
                  class="inline-flex items-center gap-1.5 rounded-pill bg-raised px-3 py-1.5 text-xs font-semibold text-ink ring-1 ring-subtle-line transition-all hover:-translate-y-0.5 hover:shadow-1"
                  :class="categoryMeta(entry.category).fg"
                >
                  <UiAppIcon :name="categoryMeta(entry.category).icon" :size="14" />
                  {{ t(entry.labelKey) }}
                </NuxtLink>
              </li>
            </ul>
          </div>

          <p class="mt-5 flex items-center gap-2 text-xs text-subtle">
            <UiAppIcon name="success" :size="15" class="text-success" />
            {{ t('home.trustNote', { count: eventCount }) }}
          </p>
        </div>

        <!-- A real event, treated as the visual anchor of the page. -->
        <div v-if="lead" class="relative min-w-0">
          <NuxtLink
            :to="localePath(`/events/${lead.id}`)"
            class="group relative block overflow-hidden rounded-2xl bg-ink shadow-3 ring-1 ring-ink/10"
          >
            <UiAppImage
              :name="lead.image.name"
              crop="wide"
              :alt="local(lead.image.alt)"
              eager
              rounded="none"
              scrim
              zoom
              sizes="(max-width: 1024px) 92vw, 560px"
              class="opacity-95"
            />
            <div class="absolute inset-x-0 top-0 flex items-start justify-between p-4">
              <span class="rounded-pill bg-brand px-3 py-1 text-2xs font-bold text-brand-on">
                {{ t('home.featuredHint') }}
              </span>
              <span
                class="flex items-center gap-1 rounded-pill bg-photo-scrim/35 px-2.5 py-1 text-2xs font-semibold text-on-photo backdrop-blur-sm"
              >
                <UiAppIcon name="heart-filled" :size="12" />
                {{ formatNumber(lead.registered, locale as 'fa' | 'en') }}
              </span>
            </div>

            <div class="absolute inset-x-0 bottom-0 p-5 text-on-photo">
              <div class="flex items-end gap-4">
                <UiAppDateBadge :date="lead.startsAt" :time-zone="lead.timeZone" tone="solid" />
                <div class="min-w-0">
                  <p class="text-2xs font-semibold uppercase tracking-[var(--tracking-wide)] text-on-photo/80">
                    {{ leadRelative }} · {{ leadParts?.time }}
                  </p>
                  <h2 class="mt-1 text-xl font-extrabold leading-snug sm:text-2xl">{{ local(lead.title) }}</h2>
                  <p class="mt-1.5 flex items-center gap-1.5 text-xs text-on-photo/85">
                    <UiAppIcon name="pin" :size="14" />
                    {{ local(lead.venue) }} · {{ local(lead.city) }}
                  </p>
                </div>
              </div>
              <div class="mt-4 flex items-center justify-between gap-3">
                <span class="flex items-center gap-2 text-xs font-medium text-on-photo/90">
                  <UiAppAvatar :name="local(lead.hostName)" size="sm" />
                  {{ t('event.hostedBy') }} {{ local(lead.hostName) }}
                </span>
                <span
                  class="inline-flex items-center gap-1 rounded-pill bg-raised px-3 py-1.5 text-xs font-bold text-ink"
                >
                  {{ t('event.joinCta') }}
                  <UiAppIcon :name="isRtl ? 'arrow-left' : 'arrow-right'" :size="14" />
                </span>
              </div>
            </div>
          </NuxtLink>

          <!-- A floating "next one" chip overlapping the hero photo: an asymmetric,
               slightly playful break from the rectangle. -->
          <NuxtLink
            v-if="runnersUp[0]"
            :to="localePath(`/events/${runnersUp[0].id}`)"
            class="absolute top-full start-4 mt-2 hidden max-w-[17rem] items-center gap-2.5 rounded-lg bg-raised p-2.5 pe-4 shadow-2 ring-1 ring-subtle-line/70 sm:flex lg:-start-6"
          >
            <UiAppDateBadge :date="runnersUp[0].startsAt" tone="soft" size="sm" />
            <span class="min-w-0">
              <span class="block truncate text-2xs font-semibold text-subtle">{{ t('home.rails.soonTitle') }}</span>
              <span class="block truncate text-sm font-bold text-ink">{{ local(runnersUp[0].title) }}</span>
              <span class="block text-2xs text-muted">{{
                relativeDayLabel(runnersUp[0].startsAt, locale as 'fa' | 'en', t)
              }}</span>
            </span>
          </NuxtLink>
        </div>
      </div>
    </section>

    <section v-if="!cards.length" class="page-container pt-12 sm:pt-16">
      <UiAppEmptyState icon="calendar" :title="t('home.emptyTitle')" :body="t('home.emptyBody')">
        <UiAppButton :to="localePath('/organizer/events/new')">{{ t('home.emptyCta') }}</UiAppButton>
      </UiAppEmptyState>
    </section>

    <!-- ======================= ROW: two picks + list ==================== -->
    <section v-if="secondary" class="page-container pt-12 sm:pt-16" :aria-labelledby="'featured-heading'">
      <UiAppSectionHeader
        id="featured-heading"
        :title="t('home.featuredTitle')"
        :hint="t('home.featuredHint')"
        :to="localePath('/discover')"
        :see-all-label="t('common.seeAll')"
      />

      <div class="grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_1fr]">
        <!-- Big second pick -->
        <NuxtLink
          :to="localePath(`/events/${secondary.id}`)"
          class="group grid min-w-0 overflow-hidden rounded-xl bg-raised ring-1 ring-subtle-line/70 transition-shadow hover:shadow-2 sm:grid-cols-[1.1fr_1fr]"
        >
          <UiAppImage
            :name="secondary.image.name"
            :crop="secondary.image.crop === 'tall' ? 'tall' : 'wide'"
            :alt="local(secondary.image.alt)"
            rounded="none"
            zoom
            class="w-full sm:h-full sm:min-h-[15rem]"
            sizes="(max-width: 640px) 92vw, 420px"
          />
          <div class="flex flex-col gap-3 p-5 sm:p-6">
            <UiAppCategoryChip :category="secondary.category" size="md" />
            <h3 class="text-xl font-extrabold leading-snug text-ink sm:text-2xl">{{ local(secondary.title) }}</h3>
            <p class="line-clamp-3 text-sm text-muted">{{ local(secondary.summary) }}</p>
            <div class="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 text-xs font-medium text-muted">
              <span class="flex items-center gap-1.5">
                <UiAppIcon name="calendar-day" :size="15" />
                {{ relativeDayLabel(secondary.startsAt, locale as 'fa' | 'en', t, new Date(), secondary.timeZone) }} ·
                {{ formatEventDate(secondary.startsAt, locale as 'fa' | 'en', secondary.timeZone).time }}
              </span>
              <span class="flex items-center gap-1.5">
                <UiAppIcon name="pin" :size="15" />
                {{ local(secondary.city) }}
              </span>
              <span class="flex items-center gap-1.5">
                <UiAppIcon name="ticket" :size="15" />
                {{ local(secondary.priceLabel) }}
              </span>
            </div>
          </div>
        </NuxtLink>

        <!-- Stacked compact list: different rhythm, no photos -->
        <div class="flex min-w-0 flex-col gap-2 rounded-xl bg-raised p-3 ring-1 ring-subtle-line/70">
          <p class="px-2 pb-1 pt-1 text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-subtle">
            {{ t('home.rails.soonTitle') }}
          </p>
          <UiAppEventCard v-for="event in runnersUp" :key="event.id" :event="event" variant="compact" />
        </div>
      </div>
    </section>

    <!-- ========================== CATEGORIES ============================ -->
    <section class="page-container pt-14 sm:pt-20" aria-labelledby="categories-heading">
      <UiAppSectionHeader id="categories-heading" :title="t('home.categoriesTitle')" :hint="t('home.categoriesHint')" />
      <ul class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <li v-for="(category, index) in categories" :key="category.id">
          <NuxtLink
            :to="{ path: localePath('/discover'), query: { category: category.id } }"
            class="group flex h-full flex-col justify-between gap-6 rounded-lg p-4 ring-1 ring-inset transition-transform duration-200 ease-[var(--ease-standard)] hover:-translate-y-1 sm:p-5"
            :class="[category.bg, index === 0 ? 'rounded-xl' : '']"
          >
            <span
              class="grid size-11 place-items-center rounded-md bg-raised/80 shadow-1 transition-transform duration-300 ease-[var(--ease-spring)] group-hover:rotate-6"
              :class="category.fg"
            >
              <UiAppIcon :name="category.icon" :size="22" />
            </span>
            <span class="block">
              <span class="block text-sm font-extrabold text-ink sm:text-base">{{ t(category.labelKey) }}</span>
              <span class="mt-0.5 block text-2xs leading-snug text-muted">{{ t(category.descriptionKey) }}</span>
            </span>
          </NuxtLink>
        </li>
      </ul>
    </section>

    <!-- ======================== SOON RAIL ============================== -->
    <section
      class="mt-16 border-y border-subtle-line bg-raised/60 py-10 sm:mt-20 sm:py-12"
      aria-labelledby="soon-heading"
    >
      <div class="page-container">
        <UiAppSectionHeader
          id="soon-heading"
          :title="t('home.rails.soonTitle')"
          :hint="t('home.rails.soonHint')"
          :to="localePath('/discover')"
          :see-all-label="t('common.seeAll')"
          @prev="soonRail?.scroll('prev')"
          @next="soonRail?.scroll('next')"
        >
          <template #controls><span /></template>
        </UiAppSectionHeader>

        <UiAppRail ref="soonRail" :label="t('a11y.railLabel')">
          <div v-for="event in soon" :key="event.id" class="w-[17.5rem] max-w-[82vw]">
            <UiAppEventCard :event="event" variant="portrait" />
          </div>
        </UiAppRail>
      </div>
    </section>

    <!-- ============== ONLINE + COMMUNITIES (varied rhythms) ============ -->
    <section
      class="page-container grid gap-10 pt-14 sm:pt-20 lg:grid-cols-[0.85fr_1.15fr]"
      aria-labelledby="communities-heading"
    >
      <div>
        <UiAppSectionHeader :title="t('home.rails.onlineTitle')" :hint="t('home.rails.onlineHint')" />
        <div class="flex flex-col gap-3">
          <NuxtLink
            v-for="event in online"
            :key="event.id"
            :to="localePath(`/events/${event.id}`)"
            class="group flex items-center gap-3 rounded-lg bg-surface-warm p-3 ring-1 ring-amber-500/15 transition-shadow hover:shadow-1"
          >
            <UiAppDateBadge :date="event.startsAt" tone="paper" />
            <span class="min-w-0 flex-1">
              <span class="flex items-center gap-1.5 text-2xs font-bold uppercase tracking-wide text-cat-craft">
                <UiAppIcon name="globe" :size="13" />
                {{ t('common.online') }}
              </span>
              <span class="mt-0.5 block truncate text-sm font-bold text-ink">{{ local(event.title) }}</span>
              <span class="block text-2xs text-muted">{{ local(event.priceLabel) }} · {{ local(event.hostName) }}</span>
            </span>
            <UiAppIcon
              :name="isRtl ? 'arrow-left' : 'arrow-right'"
              :size="16"
              class="shrink-0 text-subtle transition-transform group-hover:-translate-x-0.5 rtl:group-hover:translate-x-0.5"
            />
          </NuxtLink>
          <p v-if="online.length === 0" class="rounded-md bg-sunken p-4 text-sm text-muted">
            {{ t('home.emptyBody') }}
          </p>
        </div>
      </div>

      <div id="communities-heading">
        <UiAppSectionHeader
          :title="t('home.rails.organizersTitle')"
          :hint="t('home.rails.organizersHint')"
          :to="localePath('/discover')"
          :see-all-label="t('common.seeAll')"
        />
        <div v-if="organizers.length" class="flex flex-col gap-2">
          <NuxtLink
            v-for="organizer in organizers"
            :key="organizer.slug"
            :to="localePath(`/organizers/${organizer.slug}`)"
            class="flex items-center gap-3 rounded-lg bg-raised p-3 ring-1 ring-subtle-line/70 transition-shadow hover:shadow-1"
          >
            <UiAppAvatar :name="organizer.displayName" size="md" />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-bold text-ink">{{ organizer.displayName }}</span>
              <span class="block text-2xs text-muted">{{
                t('home.rails.organizerEvents', { count: formatNumber(organizer.count, locale as 'fa' | 'en') })
              }}</span>
            </span>
            <UiAppIcon :name="isRtl ? 'arrow-left' : 'arrow-right'" :size="16" class="shrink-0 text-subtle" />
          </NuxtLink>
        </div>
        <p v-else class="rounded-md bg-sunken p-4 text-sm text-muted">{{ t('home.emptyBody') }}</p>
      </div>
    </section>

    <!-- ========================= HOW IT WORKS ========================== -->
    <section class="mt-16 bg-ink py-14 text-canvas sm:mt-20 sm:py-16" aria-labelledby="how-heading">
      <div class="page-container">
        <div class="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p class="text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-brand-300">
              {{ t('home.weeklyTitle') }}
            </p>
            <h2 id="how-heading" class="mt-2 max-w-xl text-2xl font-extrabold text-canvas sm:text-3xl">
              {{ t('home.howTitle') }}
            </h2>
            <p class="mt-2 max-w-lg text-sm text-canvas/70">{{ t('home.weeklyBody') }}</p>
          </div>
          <UiAppButton
            :to="localePath('/discover')"
            variant="secondary"
            class="rounded-pill"
            :icon-end="isRtl ? 'arrow-left' : 'arrow-right'"
          >
            {{ t('home.searchButton') }}
          </UiAppButton>
        </div>

        <ol class="mt-10 grid gap-8 sm:grid-cols-3 sm:gap-6">
          <li v-for="(step, index) in steps" :key="step" class="relative">
            <div class="flex items-center gap-3">
              <span class="grid size-9 place-items-center rounded-pill bg-brand text-sm font-extrabold text-brand-on">
                {{ formatNumber(index + 1, locale as 'fa' | 'en') }}
              </span>
              <span class="h-px flex-1 bg-canvas/15" aria-hidden="true" />
            </div>
            <h3 class="mt-4 text-lg font-bold text-canvas">{{ t(`home.how.${step}.title`) }}</h3>
            <p class="mt-1.5 text-sm leading-relaxed text-canvas/70">{{ t(`home.how.${step}.body`) }}</p>
          </li>
        </ol>
      </div>
    </section>

    <!-- ========================= EDITORIAL ============================= -->
    <section class="page-container pt-14 sm:pt-20" aria-labelledby="editorial-heading">
      <div
        class="grid overflow-hidden rounded-2xl bg-surface-warm ring-1 ring-amber-500/15 lg:grid-cols-[1.05fr_0.95fr]"
      >
        <div class="flex min-w-0 flex-col justify-center gap-4 p-7 sm:p-10">
          <p class="text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-cat-craft">
            {{ t('home.communityTitle') }}
          </p>
          <h2 id="editorial-heading" class="max-w-md text-2xl font-extrabold leading-tight text-ink sm:text-[2rem]">
            {{ t('home.editorialTitle') }}
          </h2>
          <p class="max-w-[46ch] text-sm leading-relaxed text-muted sm:text-base">{{ t('home.editorialBody') }}</p>
          <div class="mt-1 flex flex-wrap gap-2">
            <UiAppButton :to="localePath('/help')" class="rounded-pill">{{ t('home.editorialCta') }}</UiAppButton>
            <UiAppButton
              :to="localePath('/communities')"
              variant="ghost"
              class="rounded-pill"
              :icon-end="isRtl ? 'arrow-left' : 'arrow-right'"
            >
              {{ t('home.communityCta') }}
            </UiAppButton>
          </div>
        </div>
        <div class="relative min-h-[16rem] min-w-0">
          <UiAppImage
            name="bookclub"
            crop="card"
            :alt="
              ja ? 'گروهی کوچک که دور هم نشسته‌اند و کتاب می‌خوانند' : 'A small group sitting together reading a book'
            "
            rounded="none"
            zoom
            sizes="(max-width: 1024px) 92vw, 560px"
            class="h-full"
          />
          <div
            class="absolute bottom-4 start-4 flex items-center gap-2 rounded-pill bg-raised/95 px-3 py-1.5 text-xs font-bold text-ink shadow-1"
          >
            <UiAppIcon name="communities" :size="15" class="text-cat-outdoors" />
            {{ t('home.communityCta') }}
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
