<script setup lang="ts">
// Month calendar over the real API.
//
// * The grid is computed in the page's own calendar (Jalali in fa, Gregorian in
//   en), starting on that locale's week day (Saturday in fa, Sunday in en).
// * The month window is sent to the API as Gregorian dates and interpreted in the
//   product timezone (Asia/Tehran), so a late-evening event lands on the day it
//   happens locally rather than on the server's UTC day.
// * Counts and dots come from real occurrences; selecting a day is real state.
import {
  currentMonth,
  displayToDate,
  formatDate,
  formatEventDate,
  formatMonth,
  formatNumber,
  monthGrid,
  shiftMonth,
  weekdayLabels,
  EVENT_TIME_ZONE,
  type CalendarDate,
  type LocaleCode,
} from '~/utils/datetime'
import type { ApiCalendar } from '~/types/calendar'
import { toEventCard } from '~/utils/event-view'
import type { DemoEvent } from '~/data/events'
import { categories } from '~/config/categories'

const { t, locale } = useI18n()
const { categoryMeta } = useCategory()
const localePath = useLocalePath()
const { isRtl } = useDirection()
const requestFetch = useRequestFetch()
const activeLocale = computed<LocaleCode>(() => (locale.value === 'fa' ? 'fa' : 'en'))
const ja = computed(() => activeLocale.value === 'fa')

useSeoMeta({
  title: () => t('meta.calendar.title'),
  description: () => t('meta.calendar.description'),
})

const local = (text: { fa: string; en: string }) => (ja.value ? text.fa : text.en)

// ------------------------------------------------------------- month state --
const viewMonth = ref<CalendarDate>(currentMonth(activeLocale.value))

watch(activeLocale, (value) => {
  viewMonth.value = currentMonth(value)
})

const cells = computed(() => monthGrid(viewMonth.value, activeLocale.value))
const weekdays = computed(() => weekdayLabels(activeLocale.value))
const monthLabel = computed(() => formatMonth(viewMonth.value, activeLocale.value))

const isoOf = (date: Date) => date.toISOString().slice(0, 10)
const range = computed(() => {
  const first = displayToDate({ ...viewMonth.value, day: 1 }, activeLocale.value)
  const nextMonth = shiftMonth(viewMonth.value, 1, activeLocale.value)
  const last = new Date(displayToDate({ ...nextMonth, day: 1 }, activeLocale.value).getTime() - 86_400_000)
  return { from: isoOf(first), to: isoOf(last) }
})

const { data } = await useAsyncData(
  'calendar-month',
  () =>
    requestFetch<ApiCalendar>('/api/v1/calendar', {
      query: { from: range.value.from, to: range.value.to, timezone: EVENT_TIME_ZONE },
    }),
  { watch: [range] },
)

// -------------------------------------------------------------- event map ---
const eventsByDay = computed(() => {
  const map = new Map<string, DemoEvent[]>()
  for (const day of data.value?.data.days ?? []) {
    for (const item of day.items) {
      const card = toEventCard(item.event, item.occurrence)
      if (!card) continue
      const list = map.get(day.date) ?? []
      list.push(card)
      map.set(
        day.date,
        [...list].sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
      )
    }
  }
  return map
})

const eventsForCell = (iso: string) => eventsByDay.value.get(iso) ?? []

const selectedIso = ref<string | null>(null)
const selectedCell = computed(() => cells.value.find((cell) => cell.iso === selectedIso.value) ?? null)
const selectedEvents = computed(() => (selectedIso.value ? eventsForCell(selectedIso.value) : []))
const monthEvents = computed(() => [...eventsByDay.value.values()].flat())

function select(iso: string) {
  selectedIso.value = selectedIso.value === iso ? null : iso
}

const timeOf = (event: DemoEvent) => formatEventDate(event.startsAt, activeLocale.value, event.timeZone).time

const isToday = (date: Date) => {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: EVENT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  return (
    new Intl.DateTimeFormat('en-CA', {
      timeZone: EVENT_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date) === today
  )
}

function goToday() {
  viewMonth.value = currentMonth(activeLocale.value)
}
function step(delta: number) {
  viewMonth.value = shiftMonth(viewMonth.value, delta, activeLocale.value)
  selectedIso.value = null
}

const selectedLabel = computed(() => {
  const cell = selectedCell.value
  if (!cell) return ''
  return formatDate(cell.date, activeLocale.value, { dateStyle: 'full' })
})
</script>

<template>
  <div class="pb-6">
    <!-- Header: the month is the subject, so it gets display type. -->
    <section class="border-b border-subtle-line bg-raised/60">
      <div class="page-container flex flex-wrap items-end justify-between gap-4 pb-6 pt-8 sm:pt-10">
        <div>
          <p
            class="flex items-center gap-1.5 text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-brand-strong"
          >
            <UiAppIcon name="calendar" :size="14" />
            {{ t('calendar.title') }}
          </p>
          <h1 class="mt-1.5 text-3xl font-black leading-tight tracking-tight text-ink sm:text-4xl">
            {{ t('calendar.lead') }}
          </h1>
        </div>
        <p
          class="flex items-center gap-2 rounded-pill bg-raised px-3.5 py-1.5 text-xs font-bold text-ink ring-1 ring-subtle-line"
        >
          <UiAppIcon name="communities" :size="15" class="text-brand-strong" />
          {{ t('calendar.dayEvents', { count: formatNumber(monthEvents.length, activeLocale) }) }}
        </p>
      </div>
    </section>

    <div class="page-container mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_20rem] lg:items-start">
      <!-- ---------------------------------------------------------- grid -->
      <section
        class="min-w-0 rounded-xl bg-raised p-3 ring-1 ring-subtle-line/70 sm:p-5"
        :aria-label="t('calendar.title')"
      >
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1">
            <p class="me-2 text-lg font-extrabold text-ink" aria-live="polite">{{ monthLabel }}</p>
            <button
              type="button"
              class="grid size-10 place-items-center rounded-pill text-ink transition-colors hover:bg-sunken"
              :aria-label="t('calendar.previous')"
              @click="step(-1)"
            >
              <UiAppIcon :name="isRtl ? 'chevron-right' : 'chevron-left'" :size="19" />
            </button>
            <button
              type="button"
              class="grid size-10 place-items-center rounded-pill text-ink transition-colors hover:bg-sunken"
              :aria-label="t('calendar.next')"
              @click="step(1)"
            >
              <UiAppIcon :name="isRtl ? 'chevron-left' : 'chevron-right'" :size="19" />
            </button>
          </div>
          <button
            type="button"
            class="rounded-pill bg-sunken px-3.5 py-1.5 text-xs font-bold text-ink transition-colors hover:bg-brand-soft hover:text-brand-strong"
            @click="goToday"
          >
            {{ t('calendar.today') }}
          </button>
        </div>

        <table class="w-full table-fixed border-collapse">
          <caption class="sr-only">
            {{
              monthLabel
            }}
          </caption>
          <thead>
            <tr>
              <th
                v-for="day in weekdays"
                :key="day"
                scope="col"
                class="pb-2 text-center text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-subtle"
              >
                {{ day }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="week in Math.ceil(cells.length / 7)" :key="week">
              <td v-for="cell in cells.slice((week - 1) * 7, week * 7)" :key="cell.iso" class="p-0.5 align-top">
                <template v-if="cell.inMonth">
                  <button
                    type="button"
                    class="group relative flex h-12 w-full flex-col items-center justify-center gap-1 rounded-md text-xs transition-colors sm:h-[4.5rem] sm:text-sm"
                    :class="[
                      selectedIso === cell.iso
                        ? 'bg-ink text-canvas'
                        : isToday(cell.date)
                          ? 'bg-brand-soft font-bold text-brand-strong ring-1 ring-inset ring-brand/25'
                          : 'text-ink hover:bg-sunken',
                    ]"
                    :aria-pressed="selectedIso === cell.iso"
                    :aria-label="`${formatDate(cell.date, activeLocale, { dateStyle: 'full' })} — ${t('calendar.dayEvents', { count: formatNumber(eventsForCell(cell.iso).length, activeLocale) })}`"
                    @click="select(cell.iso)"
                  >
                    <time :datetime="cell.iso" class="tabular-nums">{{ formatNumber(cell.day, activeLocale) }}</time>
                    <span v-if="eventsForCell(cell.iso).length" class="flex items-center gap-0.5" aria-hidden="true">
                      <span
                        v-for="event in eventsForCell(cell.iso).slice(0, 3)"
                        :key="event.id"
                        class="size-1.5 rounded-pill"
                        :style="{ backgroundColor: categoryMeta(event.category).hue }"
                      />
                    </span>
                    <span v-else class="h-1.5 opacity-0" aria-hidden="true" />
                  </button>
                </template>
                <div
                  v-else
                  class="flex h-12 items-center justify-center text-xs text-subtle/40 sm:h-[4.5rem] sm:text-sm"
                >
                  {{ formatNumber(cell.day, activeLocale) }}
                </div>
              </td>
            </tr>
          </tbody>
        </table>

        <!-- Legend: colour is paired with the category name, never colour alone. -->
        <div class="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-subtle-line pt-3">
          <span class="text-2xs font-semibold text-subtle">{{ t('calendar.legend') }}</span>
          <span v-for="category in categories" :key="category.id" class="flex items-center gap-1 text-2xs text-muted">
            <span class="size-2 rounded-pill" :style="{ backgroundColor: category.hue }" aria-hidden="true" />
            {{ t(category.labelKey) }}
          </span>
        </div>
      </section>

      <!-- ------------------------------------------------ day / month panel -->
      <aside class="lg:sticky lg:top-[calc(var(--layout-header)+1rem)]">
        <div class="rounded-xl bg-raised p-4 ring-1 ring-subtle-line/70">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-sm font-extrabold text-ink">
              {{ selectedCell ? t('calendar.selectedDay', { day: selectedLabel }) : t('calendar.listTitle') }}
            </h2>
            <button
              v-if="selectedCell"
              type="button"
              class="rounded-pill p-1.5 text-subtle hover:bg-sunken hover:text-ink"
              :aria-label="t('common.clear')"
              @click="selectedIso = null"
            >
              <UiAppIcon name="close" :size="15" />
            </button>
          </div>

          <div class="mt-3 flex flex-col gap-2" aria-live="polite">
            <template v-if="selectedCell">
              <p v-if="selectedEvents.length" class="px-1 text-2xs font-semibold text-subtle">
                {{ selectedEvents.map((event) => timeOf(event)).join(' · ') }}
              </p>
              <UiAppEventCard v-for="event in selectedEvents" :key="event.id" :event="event" variant="compact" />
              <div v-if="selectedEvents.length === 0" class="rounded-md bg-sunken px-3 py-6 text-center">
                <p class="text-sm font-semibold text-ink">{{ t('calendar.noEvents') }}</p>
                <p class="mt-1 text-xs text-muted">{{ t('calendar.noEventsHint') }}</p>
              </div>
            </template>

            <template v-else>
              <UiAppEventCard
                v-for="event in monthEvents.slice(0, 6)"
                :key="event.id"
                :event="event"
                variant="compact"
              />
              <div v-if="monthEvents.length === 0" class="rounded-md bg-sunken px-3 py-6 text-center">
                <p class="text-sm font-semibold text-ink">{{ t('calendar.listEmpty') }}</p>
                <p class="mt-1 text-xs text-muted">{{ t('calendar.listEmptyHint') }}</p>
              </div>
              <UiAppButton
                v-else
                :to="localePath('/discover')"
                variant="ghost"
                size="sm"
                class="mt-1 justify-between"
                block
                :icon-end="isRtl ? 'arrow-left' : 'arrow-right'"
              >
                {{ t('common.seeAll') }}
              </UiAppButton>
            </template>
          </div>
        </div>

        <!-- A quiet monthly pick, so the aside is not just a list. -->
        <div v-if="!selectedCell && monthEvents[0]" class="mt-4 overflow-hidden rounded-xl bg-ink text-canvas">
          <UiAppImage
            :name="monthEvents[0].image.name"
            crop="wide"
            :alt="local(monthEvents[0].image.alt)"
            rounded="none"
            scrim
            sizes="320px"
            class="opacity-90"
          />
          <div class="p-4">
            <p class="text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-brand-300">
              {{ t('home.featuredTitle') }}
            </p>
            <p class="mt-1 text-sm font-bold">{{ local(monthEvents[0].title) }}</p>
            <NuxtLink
              :to="localePath(`/events/${monthEvents[0].id}`)"
              class="mt-2 inline-flex items-center gap-1 text-xs font-bold text-brand-300 hover:underline"
            >
              {{ t('calendar.viewEvent') }}
              <UiAppIcon :name="isRtl ? 'arrow-left' : 'arrow-right'" :size="14" />
            </NuxtLink>
          </div>
        </div>
      </aside>
    </div>
  </div>
</template>
