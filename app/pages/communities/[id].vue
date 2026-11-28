<script setup lang="ts">
// Community detail — a community's own cover, identity, members, and its events.
//
// Composition is deliberately different from the event detail page: a wide cover
// with a circular mark that breaks the top edge, then two columns (events as rows,
// a side panel with the facts and the members).
import { communityById, demoCommunities, eventsForCommunity } from '~/data/events'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const { isRtl } = useDirection()
const ja = computed(() => locale.value === 'fa')

const id = computed(() => String(route.params.id ?? ''))
const community = computed(() => communityById(id.value))

if (!community.value) {
  throw createError({ statusCode: 404, statusMessage: 'Community not found', fatal: true })
}

useSeoMeta({
  title: () =>
    community.value
      ? `${ja.value ? community.value.name.fa : community.value.name.en} — ${t('communities.title')}`
      : t('meta.community.title'),
  description: () =>
    community.value
      ? ja.value
        ? community.value.tagline.fa
        : community.value.tagline.en
      : t('meta.community.description'),
})

const local = (text: { fa: string; en: string }) => (ja.value ? text.fa : text.en)

const upcoming = computed(() => eventsForCommunity(id.value).sort((a, b) => a.startsAt.localeCompare(b.startsAt)))
const related = computed(() =>
  demoCommunities
    .filter((entry) => entry.id !== id.value && entry.categories.some((c) => community.value?.categories.includes(c)))
    .slice(0, 3),
)
const joined = ref(false)

// A round avatar row is generated from the member count, deterministically, so the
// panel shows faces without inventing named people.
const memberFaces = ['سا', 'نم', 'بر', 'لم', 'ما', 'هص', 'کپ', 'سک']
const facesFor = (count: number) => memberFaces.slice(0, count)

// The cover is the community's most recent event photo, or the abstract mark.
const cover = computed(() => upcoming.value[0]?.image ?? community.value?.image ?? { name: 'community-mark' as const })
</script>

<template>
  <div v-if="community" class="pb-6">
    <!-- Cover: wide photograph, with the community's mark overlapping its edge. -->
    <section class="relative">
      <UiAppImage
        :name="cover.name"
        crop="wide"
        :alt="ja ? 'تصویر سرصفحه‌ی جامعه' : 'Community cover image'"
        rounded="none"
        scrim
        eager
        sizes="100vw"
        position="50% 40%"
        class="h-[15rem] sm:h-[19rem]"
      />
      <div class="page-container absolute inset-x-0 bottom-0">
        <div class="flex flex-wrap items-end gap-4 pb-1">
          <span class="relative -mb-8 shrink-0">
            <UiAppImage
              v-if="community.image"
              :name="community.image.name"
              crop="square"
              :alt="local(community.image.alt)"
              rounded="pill"
              sizes="144px"
              class="size-24 ring-4 ring-raised sm:size-28"
            />
            <span
              v-else
              class="grid size-24 place-items-center rounded-pill bg-raised text-2xl font-black text-ink ring-4 ring-raised sm:size-28"
              aria-hidden="true"
            >
              {{ ja ? community.initials.fa : community.initials.en }}
            </span>
          </span>
        </div>
      </div>
    </section>

    <div class="page-container">
      <div class="mt-12 flex flex-wrap items-start justify-between gap-4 sm:mt-8 sm:ms-36">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <UiAppCategoryChip v-for="category in community.categories" :key="category" :category="category" />
            <span class="flex items-center gap-1 text-xs font-semibold text-muted">
              <UiAppIcon name="pin" :size="14" />
              {{ local(community.city) }}
            </span>
          </div>
          <h1 class="mt-2 text-3xl font-black leading-tight tracking-tight text-ink sm:text-4xl">
            {{ local(community.name) }}
          </h1>
          <p class="mt-1.5 max-w-[52ch] text-sm text-muted sm:text-base">{{ local(community.tagline) }}</p>
        </div>
        <div class="flex gap-2">
          <UiAppButton
            :variant="joined ? 'secondary' : 'primary'"
            :icon="joined ? 'check' : 'plus'"
            class="rounded-pill"
            :aria-pressed="joined"
            @click="joined = !joined"
          >
            {{ joined ? t('community.joinedCta') : t('community.joinCta') }}
          </UiAppButton>
          <UiAppButton variant="secondary" icon="share" class="rounded-pill">
            <span class="sr-only sm:not-sr-only">{{ t('community.shareCta') }}</span>
          </UiAppButton>
        </div>
      </div>

      <p class="mt-3 flex items-start gap-2 rounded-md bg-sunken px-3 py-2 text-2xs text-muted">
        <UiAppIcon name="info" :size="14" class="mt-0.5 shrink-0" />
        {{ t('community.membersNote') }}
      </p>

      <div class="mt-8 grid gap-8 lg:grid-cols-[1fr_20rem] lg:items-start">
        <!-- Events as rows, grouped by time. -->
        <section aria-labelledby="community-events">
          <div class="mb-4 flex items-end justify-between gap-3">
            <div>
              <h2 id="community-events" class="text-2xl font-extrabold text-ink">{{ t('community.upcoming') }}</h2>
              <p class="mt-0.5 text-sm text-muted">
                {{ t('communities.events', { count: formatNumber(upcoming.length, locale as 'fa' | 'en') }) }}
              </p>
            </div>
            <NuxtLink
              :to="localePath('/discover')"
              class="hidden items-center gap-1 rounded-pill px-3 py-1.5 text-sm font-semibold text-ink hover:bg-sunken sm:inline-flex"
            >
              {{ t('common.seeAll') }}
              <UiAppIcon :name="isRtl ? 'arrow-left' : 'arrow-right'" :size="16" />
            </NuxtLink>
          </div>

          <div v-if="upcoming.length" class="flex flex-col gap-3">
            <UiAppEventCard v-for="event in upcoming" :key="event.id" :event="event" variant="wide" />
          </div>
          <UiAppEmptyState
            v-else
            icon="calendar"
            :title="t('community.noUpcoming')"
            :body="t('community.noUpcomingBody')"
          />

          <!-- Past events are just a note in this build: no invented history. -->
          <div class="mt-8 rounded-lg bg-sunken px-4 py-5">
            <p class="text-sm font-bold text-ink">{{ t('community.past') }}</p>
            <p class="mt-1 text-xs text-muted">{{ t('community.noPast') }}</p>
          </div>
        </section>

        <!-- Side panel: facts, members, related communities. -->
        <aside class="flex flex-col gap-4 lg:sticky lg:top-[calc(var(--layout-header)+1rem)]">
          <div class="rounded-xl bg-raised p-4 ring-1 ring-subtle-line/70">
            <dl class="grid grid-cols-2 gap-3">
              <div class="rounded-md bg-sunken p-3">
                <dt class="text-2xs font-semibold text-subtle">{{ t('community.stats.members') }}</dt>
                <dd class="mt-0.5 text-lg font-extrabold text-ink tabular-nums">
                  {{ formatNumber(community.members, locale as 'fa' | 'en') }}
                </dd>
              </div>
              <div class="rounded-md bg-sunken p-3">
                <dt class="text-2xs font-semibold text-subtle">{{ t('community.stats.events') }}</dt>
                <dd class="mt-0.5 text-lg font-extrabold text-ink tabular-nums">
                  {{ formatNumber(community.eventsCount, locale as 'fa' | 'en') }}
                </dd>
              </div>
            </dl>

            <p class="mt-4 text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-subtle">
              {{ t('community.members') }}
            </p>
            <div class="mt-2 flex items-center">
              <UiAppAvatar
                v-for="(face, index) in facesFor(6)"
                :key="face"
                :name="face"
                size="sm"
                ring
                :class="index === 0 ? '' : '-ms-2'"
              />
              <span
                class="-ms-2 grid size-8 place-items-center rounded-pill bg-ink text-2xs font-bold text-canvas ring-2 ring-raised"
              >
                +{{ formatNumber(Math.max(community.members - 6, 0), locale as 'fa' | 'en') }}
              </span>
            </div>
          </div>

          <div v-if="related.length" class="rounded-xl bg-raised p-4 ring-1 ring-subtle-line/70">
            <p class="text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-subtle">
              {{ t('home.rails.communitiesTitle') }}
            </p>
            <ul class="mt-3 flex flex-col gap-3">
              <li v-for="entry in related" :key="entry.id">
                <NuxtLink :to="localePath(`/communities/${entry.id}`)" class="group flex items-center gap-3">
                  <UiAppImage
                    v-if="entry.image"
                    :name="entry.image.name"
                    crop="square"
                    :alt="local(entry.image.alt)"
                    rounded="pill"
                    sizes="44px"
                    class="size-11"
                  />
                  <span
                    v-else
                    class="grid size-11 shrink-0 place-items-center rounded-pill bg-cat-learning-soft text-sm font-bold text-cat-learning"
                    aria-hidden="true"
                  >
                    {{ ja ? entry.initials.fa : entry.initials.en }}
                  </span>
                  <span class="min-w-0">
                    <span class="block truncate text-sm font-bold text-ink group-hover:text-brand-strong">{{
                      local(entry.name)
                    }}</span>
                    <span class="block text-2xs text-muted">{{
                      t('communities.members', { count: formatNumber(entry.members, locale as 'fa' | 'en') })
                    }}</span>
                  </span>
                </NuxtLink>
              </li>
            </ul>
          </div>
        </aside>
      </div>

      <NuxtLink
        :to="localePath('/communities')"
        class="mt-10 inline-flex items-center gap-1.5 text-sm font-semibold text-link hover:underline"
      >
        <UiAppIcon :name="isRtl ? 'arrow-right' : 'arrow-left'" :size="16" />
        {{ t('community.backToCommunities') }}
      </NuxtLink>
    </div>
  </div>
</template>
