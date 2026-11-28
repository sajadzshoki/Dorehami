<script setup lang="ts">
// Event detail — the page where somebody decides to go.
//
// Layout: a full-bleed photo header with the essential facts arranged *on* the
// photograph, then a two-column body — the story and practical details on one side,
// a sticky booking panel on the other. The panel is the only sticky element on the
// page, so the decision is always one thumb away without shouting.
import { communityById, demoEvents, eventsAt } from '~/data/events'
import { capacityLabel } from '~/utils/datetime'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const { isRtl } = useDirection()
const ja = computed(() => locale.value === 'fa')

const id = computed(() => String(route.params.id ?? ''))
const event = computed(() => eventsAt(id.value))

if (!event.value) {
  throw createError({ statusCode: 404, statusMessage: 'Event not found', fatal: true })
}

useSeoMeta({
  title: () =>
    event.value
      ? `${ja.value ? event.value.title.fa : event.value.title.en} — ${t('meta.event.title')}`
      : t('meta.event.title'),
  description: () =>
    event.value ? (ja.value ? event.value.summary.fa : event.value.summary.en) : t('meta.event.description'),
})

const local = (text: { fa: string; en: string }) => (ja.value ? text.fa : text.en)
const parts = computed(() => formatEventDate(event.value!.startsAt, locale.value as 'fa' | 'en'))
const relative = computed(() => relativeDayLabel(event.value!.startsAt, locale.value as 'fa' | 'en', t))
const duration = computed(() => durationLabel(event.value!.durationMinutes, locale.value as 'fa' | 'en', t))
const capacity = computed(() =>
  capacityLabel(event.value!.registered, event.value!.capacity, locale.value as 'fa' | 'en', t),
)
const spotsLeft = computed(() => event.value!.capacity - event.value!.registered)
const full = computed(() => spotsLeft.value <= 0)
const community = computed(() => (event.value?.communityId ? communityById(event.value.communityId) : undefined))
const similar = computed(() =>
  demoEvents
    .filter(
      (entry) =>
        entry.id !== id.value && (entry.category === event.value!.category || entry.cityId === event.value!.cityId),
    )
    .slice(0, 3),
)

const saved = ref(false)
const joined = ref(false)
const shareLabel = ref<string>(t('event.shareCta'))

async function share() {
  const url = window.location.href
  const data = { title: local(event.value!.title), url }
  try {
    if (navigator.share) {
      await navigator.share(data)
      return
    }
    await navigator.clipboard.writeText(url)
    shareLabel.value = t('ui.toast.copied')
    setTimeout(() => {
      shareLabel.value = t('event.shareCta')
    }, 2000)
  } catch {
    // Sharing cancelled by the user — not an error worth surfacing.
  }
}

const agenda = computed(() => [
  {
    label: t('event.dateAndTime'),
    value: `${parts.value.weekday} ${parts.value.day} ${parts.value.month} · ${parts.value.time}`,
    note: duration.value,
  },
  { label: t('event.location'), value: local(event.value!.venue), note: local(event.value!.city) },
  {
    label: t('event.price'),
    value: local(event.value!.priceLabel),
    note: event.value!.price === 'free' ? t('common.free') : '',
  },
  {
    label: t('event.formatLabel'),
    value: event.value!.format === 'online' ? t('common.online') : t('common.inPerson'),
    note: '',
  },
])
</script>

<template>
  <div v-if="event" class="pb-8">
    <!-- Breadcrumb -->
    <nav
      :aria-label="t('a11y.breadcrumb')"
      class="page-container flex items-center gap-1.5 pb-3 pt-5 text-xs text-subtle"
    >
      <NuxtLink :to="localePath('/discover')" class="hover:text-ink">{{ t('event.breadcrumbEvents') }}</NuxtLink>
      <UiAppIcon :name="isRtl ? 'chevron-left' : 'chevron-right'" :size="13" />
      <span class="truncate text-muted">{{ local(event.title) }}</span>
    </nav>

    <!-- ============================ photo header ======================== -->
    <section class="page-container">
      <div class="relative overflow-hidden rounded-2xl bg-ink sm:rounded-[2rem]">
        <UiAppImage
          :name="event.image.name"
          crop="wide"
          :alt="local(event.image.alt)"
          :position="event.image.position"
          rounded="none"
          scrim
          eager
          sizes="(max-width: 1240px) 100vw, 1240px"
          class="h-[19rem] sm:h-[24rem] lg:h-[27rem]"
        />

        <div class="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-4">
          <div class="flex flex-wrap items-center gap-2">
            <UiAppCategoryChip :category="event.category" class="bg-white/95 shadow-1" />
            <span
              v-if="event.format === 'online'"
              class="inline-flex items-center gap-1 rounded-pill bg-white/95 px-2.5 py-1 text-2xs font-bold text-cat-tech shadow-1"
            >
              <UiAppIcon name="globe" :size="13" />
              {{ t('common.online') }}
            </span>
            <span
              v-if="event.price === 'free'"
              class="rounded-pill bg-brand px-2.5 py-1 text-2xs font-bold text-white shadow-1"
            >
              {{ t('common.free') }}
            </span>
          </div>
          <div class="flex gap-1.5">
            <button
              type="button"
              class="grid size-10 place-items-center rounded-pill bg-white/95 text-ink shadow-1 transition-transform active:scale-95"
              :aria-pressed="saved"
              :aria-label="saved ? t('event.savedCta') : t('event.saveCta')"
              @click="saved = !saved"
            >
              <UiAppIcon :name="saved ? 'bookmark-filled' : 'bookmark'" :size="19" />
            </button>
            <button
              type="button"
              class="grid size-10 place-items-center rounded-pill bg-white/95 text-ink shadow-1 transition-transform active:scale-95"
              :aria-label="shareLabel"
              @click="share"
            >
              <UiAppIcon name="share" :size="18" />
            </button>
          </div>
        </div>

        <div class="absolute inset-x-0 bottom-0 p-4 text-white sm:p-7">
          <div class="flex items-end gap-4">
            <UiAppDateBadge :date="event.startsAt" tone="solid" />
            <div class="min-w-0">
              <p class="text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-white/80">
                {{ relative }} · {{ parts.time }}
              </p>
              <h1 class="mt-1 text-2xl font-black leading-tight sm:text-4xl">{{ local(event.title) }}</h1>
              <p class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/85">
                <span class="flex items-center gap-1.5">
                  <UiAppIcon name="pin" :size="14" />
                  {{ local(event.venue) }} · {{ local(event.city) }}
                </span>
                <span class="flex items-center gap-1.5">
                  <UiAppIcon name="communities" :size="14" />
                  {{ capacity }}
                </span>
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <div class="page-container mt-8 grid gap-8 lg:grid-cols-[1fr_22rem] lg:items-start">
      <!-- ============================== main ============================ -->
      <div>
        <section aria-labelledby="about-heading">
          <h2 id="about-heading" class="text-xl font-extrabold text-ink">{{ t('event.about') }}</h2>
          <p class="mt-2 max-w-[62ch] text-base leading-relaxed text-muted">{{ local(event.summary) }}</p>
        </section>

        <!-- Practical facts as a definition grid, not another photo card. -->
        <section class="mt-7" aria-labelledby="facts-heading">
          <h2 id="facts-heading" class="text-xl font-extrabold text-ink">{{ t('event.whatToExpect') }}</h2>
          <dl class="mt-3 grid gap-3 sm:grid-cols-2">
            <div
              v-for="(item, index) in agenda"
              :key="item.label"
              class="flex items-start gap-3 rounded-lg bg-raised p-4 ring-1 ring-subtle-line/70"
            >
              <span
                class="grid size-9 shrink-0 place-items-center rounded-md"
                :class="index % 2 === 0 ? 'bg-brand-soft text-brand-strong' : 'bg-cat-outdoors-soft text-cat-outdoors'"
                aria-hidden="true"
              >
                <UiAppIcon
                  :name="index === 0 ? 'calendar-day' : index === 1 ? 'pin' : index === 2 ? 'ticket' : 'globe'"
                  :size="18"
                />
              </span>
              <div class="min-w-0">
                <dt class="text-2xs font-semibold uppercase tracking-wide text-subtle">{{ item.label }}</dt>
                <dd class="mt-0.5 text-sm font-bold text-ink">{{ item.value }}</dd>
                <dd v-if="item.note" class="text-2xs text-muted">{{ item.note }}</dd>
              </div>
            </div>
          </dl>
        </section>

        <!-- Host strip -->
        <section
          class="mt-7 flex flex-wrap items-center gap-4 rounded-xl bg-surface-warm p-4 ring-1 ring-amber-500/15"
          aria-labelledby="host-heading"
        >
          <UiAppAvatar :name="local(event.hostName)" size="lg" />
          <div class="min-w-0 flex-1">
            <p id="host-heading" class="text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-cat-craft">
              {{ t('event.hostedBy') }}
            </p>
            <p class="text-base font-extrabold text-ink">{{ local(event.hostName) }}</p>
            <p class="text-xs text-muted">{{ t('event.charityNote') }}</p>
          </div>
          <span
            class="flex items-center gap-1.5 rounded-pill bg-raised px-3 py-1.5 text-2xs font-bold text-ink shadow-1"
          >
            <UiAppIcon name="star" :size="14" class="text-warning" />
            {{ formatNumber(4.9, locale as 'fa' | 'en') }}
          </span>
        </section>

        <!-- Community -->
        <NuxtLink
          v-if="community"
          :to="localePath(`/communities/${community.id}`)"
          class="group mt-3 flex items-center gap-3 rounded-xl bg-raised p-4 ring-1 ring-subtle-line/70 transition-shadow hover:shadow-1"
        >
          <span
            class="grid size-11 shrink-0 place-items-center rounded-pill bg-cat-learning-soft text-sm font-bold text-cat-learning"
            aria-hidden="true"
          >
            {{ ja ? community.initials.fa : community.initials.en }}
          </span>
          <span class="min-w-0 flex-1">
            <span class="block text-2xs font-semibold text-subtle">{{ t('event.communityLabel') }}</span>
            <span class="block truncate text-sm font-bold text-ink group-hover:text-brand-strong">{{
              local(community.name)
            }}</span>
          </span>
          <UiAppIcon :name="isRtl ? 'arrow-left' : 'arrow-right'" :size="16" class="shrink-0 text-subtle" />
        </NuxtLink>

        <p class="mt-5 flex items-start gap-2 rounded-md bg-sunken px-3 py-2.5 text-xs text-muted">
          <UiAppIcon name="info" :size="15" class="mt-0.5 shrink-0" />
          {{ t('event.demoNotice') }}
        </p>
      </div>

      <!-- ============================= booking =========================== -->
      <aside class="lg:sticky lg:top-[calc(var(--layout-header)+1rem)]">
        <div class="rounded-xl bg-raised p-4 shadow-2 ring-1 ring-subtle-line/70">
          <div class="flex items-baseline justify-between gap-2">
            <p class="text-xl font-black text-ink">{{ local(event.priceLabel) }}</p>
            <p
              class="text-xs font-semibold"
              :class="full ? 'text-danger' : spotsLeft <= 3 ? 'text-warning' : 'text-success'"
            >
              {{
                full
                  ? t('event.capacityFull')
                  : t('event.spotsLeft', { count: formatNumber(spotsLeft, locale as 'fa' | 'en') })
              }}
            </p>
          </div>

          <!-- Capacity: a bar plus words. The bar is decoration, the words are the signal. -->
          <div class="mt-3">
            <div class="h-1.5 w-full overflow-hidden rounded-pill bg-sunken" aria-hidden="true">
              <div
                class="h-full rounded-pill bg-brand-strong transition-[width] duration-500"
                :style="{ width: `${Math.min((event.registered / event.capacity) * 100, 100)}%` }"
              />
            </div>
            <p class="mt-1.5 text-2xs text-muted">
              {{ capacity }} ·
              {{ t('event.attendeeNote', { count: formatNumber(event.registered, locale as 'fa' | 'en') }) }}
            </p>
          </div>

          <UiAppButton
            class="mt-4"
            block
            :variant="joined ? 'secondary' : 'primary'"
            :icon="joined ? 'check' : 'ticket'"
            :disabled="full && !joined"
            @click="joined = !joined"
          >
            {{ joined ? t('event.joinedCta') : full ? t('event.fullCta') : t('event.joinCta') }}
          </UiAppButton>

          <div class="mt-2 grid grid-cols-2 gap-2">
            <UiAppButton
              variant="secondary"
              size="sm"
              :icon="saved ? 'bookmark-filled' : 'bookmark'"
              :aria-pressed="saved"
              @click="saved = !saved"
            >
              {{ saved ? t('event.savedCta') : t('event.saveCta') }}
            </UiAppButton>
            <UiAppButton variant="secondary" size="sm" icon="share" @click="share">{{ shareLabel }}</UiAppButton>
          </div>

          <p class="mt-3 flex items-start gap-1.5 text-2xs leading-relaxed text-subtle">
            <UiAppIcon name="calendar-plus" :size="14" class="mt-px shrink-0" />
            {{ t('event.calendarNote') }}
          </p>

          <dl class="mt-4 flex flex-col gap-3 border-t border-subtle-line pt-4">
            <div v-for="item in agenda.slice(0, 3)" :key="item.label" class="flex items-start gap-2.5">
              <UiAppIcon
                :name="
                  item.label === t('event.location')
                    ? 'pin'
                    : item.label === t('event.price')
                      ? 'ticket'
                      : 'calendar-day'
                "
                :size="16"
                class="mt-0.5 shrink-0 text-subtle"
              />
              <div>
                <dt class="text-2xs font-semibold text-subtle">{{ item.label }}</dt>
                <dd class="text-sm font-semibold text-ink">{{ item.value }}</dd>
              </div>
            </div>
          </dl>
        </div>
      </aside>
    </div>

    <!-- ============================ similar ============================= -->
    <section v-if="similar.length" class="page-container mt-14" aria-labelledby="similar-heading">
      <UiAppSectionHeader
        id="similar-heading"
        :title="t('event.moreLikeThis')"
        :hint="t('event.moreLikeThisHint')"
        :to="localePath('/discover')"
        :see-all-label="t('common.seeAll')"
      />
      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <UiAppEventCard v-for="entry in similar" :key="entry.id" :event="entry" variant="portrait" />
      </div>
    </section>
  </div>
</template>
