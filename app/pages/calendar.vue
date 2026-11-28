<script setup lang="ts">
// Month calendar shell. The grid is computed in the page's own calendar (Jalali in
// fa, Gregorian in en) — see app/utils/datetime.ts — and navigation is real state,
// so the control is fully exercisable before any event data exists.
import { currentMonth, formatMonth, formatNumber, monthGrid, shiftMonth, weekdayLabels } from '~/utils/datetime'

const { t, locale } = useI18n()
const activeLocale = computed(() => (locale.value === 'fa' ? 'fa' : 'en'))

useSeoMeta({
  title: () => t('meta.calendar.title'),
  description: () => t('meta.calendar.description'),
})

const viewMonth = ref(currentMonth(activeLocale.value))

// A locale switch changes the calendar system, so re-anchor on today.
watch(activeLocale, (value) => {
  viewMonth.value = currentMonth(value)
})

const cells = computed(() => monthGrid(viewMonth.value, activeLocale.value))
const weekdays = computed(() => weekdayLabels(activeLocale.value))
const monthLabel = computed(() => {
  const [monthName = '', year = ''] = formatMonth(viewMonth.value, activeLocale.value).split(' ')
  return t('calendar.monthLabel', { month: monthName, year })
})

const isToday = (date: Date) => {
  const now = new Date()
  return (
    date.toISOString().slice(0, 10) ===
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString().slice(0, 10)
  )
}

function goToday() {
  viewMonth.value = currentMonth(activeLocale.value)
}
function step(delta: number) {
  viewMonth.value = shiftMonth(viewMonth.value, delta, activeLocale.value)
}
</script>

<template>
  <div class="page-container py-10">
    <header class="max-w-2xl">
      <h1 class="text-3xl font-semibold text-ink">{{ t('calendar.title') }}</h1>
      <p class="mt-2 text-muted">{{ t('calendar.lead') }}</p>
    </header>

    <section class="mt-8 rounded-lg border border-subtle-line bg-raised p-4 sm:p-6" :aria-label="t('calendar.title')">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2">
          <button
            type="button"
            class="grid size-10 place-items-center rounded-sm border border-strong text-ink hover:bg-sunken"
            :aria-label="t('calendar.previous')"
            @click="step(-1)"
          >
            <UiAppIcon :name="locale === 'fa' ? 'arrow-right' : 'arrow-left'" :size="18" />
          </button>
          <button
            type="button"
            class="grid size-10 place-items-center rounded-sm border border-strong text-ink hover:bg-sunken"
            :aria-label="t('calendar.next')"
            @click="step(1)"
          >
            <UiAppIcon :name="locale === 'fa' ? 'arrow-left' : 'arrow-right'" :size="18" />
          </button>
          <p class="ms-1 text-lg font-semibold text-ink" aria-live="polite">{{ monthLabel }}</p>
        </div>
        <UiAppButton variant="secondary" size="sm" @click="goToday">{{ t('calendar.today') }}</UiAppButton>
      </div>

      <table class="mt-5 w-full border-collapse text-center">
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
              class="pb-2 text-xs font-semibold uppercase tracking-[var(--tracking-wide)] text-subtle"
            >
              {{ day }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="week in Math.ceil(cells.length / 7)" :key="week">
            <td v-for="cell in cells.slice((week - 1) * 7, week * 7)" :key="cell.iso" class="p-0.5 align-top">
              <div
                class="flex h-16 flex-col items-center justify-center gap-1 rounded-sm border text-sm sm:h-20"
                :class="[
                  cell.inMonth
                    ? 'border-subtle-line bg-canvas text-ink'
                    : 'border-transparent bg-transparent text-subtle/60',
                  isToday(cell.date) && cell.inMonth ? 'border-accent bg-accent-soft font-semibold text-brand' : '',
                ]"
              >
                <time :datetime="cell.iso">{{ formatNumber(cell.day, activeLocale) }}</time>
                <span v-if="isToday(cell.date) && cell.inMonth" class="text-2xs text-brand">{{
                  t('datetime.today')
                }}</span>
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      <p class="mt-4 flex items-center gap-2 text-sm text-muted">
        <UiAppIcon name="info" :size="16" class="text-subtle" />
        {{ t('calendar.noEvents') }} — {{ t('calendar.noEventsHint') }}
      </p>
    </section>
  </div>
</template>
