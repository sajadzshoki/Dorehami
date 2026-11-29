<script setup lang="ts">
// Create a draft (single session or recurring series). Publishing is a separate,
// deliberate action on the manage page, matching the domain's state machine.
import { categories } from '~/config/categories'
import type { OrganizerEvent, RecurrenceRule } from '~/types/events'
import { isValidIanaZone, wallClockToIso } from '~/utils/timezone'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const requestFetch = useRequestFetch()
const { authenticated, pending: sessionPending } = useSession()
const ja = computed(() => locale.value === 'fa')

useSeoMeta({
  title: () => t('organizer.newEvent'),
  robots: 'noindex, nofollow',
})

const catalog = await useAsyncData('catalog-new-event', () =>
  requestFetch<{ data: { cities: { slug: string; nameFa: string; nameEn: string }[] } }>('/api/v1/catalog'),
)

const cityOptions = computed(() => [
  { value: '', label: t('discover.anyCity') },
  ...(catalog.data.value?.data.cities ?? []).map((city) => ({
    value: city.slug,
    label: ja.value ? city.nameFa : city.nameEn,
  })),
])

const categoryOptions = computed(() => categories.map((category) => ({ ...category, label: t(category.labelKey) })))
const weekdays = computed(() =>
  Array.from({ length: 7 }, (_, index) => {
    const date = new Date(Date.UTC(2024, 0, 7 + index)) // a known Sunday
    return {
      value: index,
      label: new Intl.DateTimeFormat(ja.value ? 'fa-IR' : 'en-US', { weekday: 'short' }).format(date),
    }
  }),
)

const form = reactive({
  title: '',
  description: '',
  format: 'in_person' as 'in_person' | 'online' | 'hybrid',
  city: 'tehran',
  venueText: '',
  onlineUrl: '',
  capacity: '20',
  categories: [] as string[],
  startLocal: '',
  timezone: 'Asia/Tehran',
  durationMinutes: '90',
  recurring: false,
  frequency: 'weekly' as RecurrenceRule['frequency'],
  interval: '1',
  weekdays: [5] as number[],
  count: '8',
  until: '',
})

// Default: tomorrow 18:00 in Tehran, rendered as a wall clock for the input.
const tomorrow = new Date(Date.now() + 86_400_000)
form.startLocal = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tehran',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
  .format(tomorrow)
  .replace(', ', 'T')

const error = ref('')
const fieldErrors = ref<Record<string, string>>({})
const busy = ref(false)

const needsPlace = computed(() => form.format !== 'online')
const needsOnline = computed(() => form.format !== 'in_person')
const formatOptions = computed(() => [
  { value: 'in_person', label: t('common.inPerson') },
  { value: 'online', label: t('common.online') },
  { value: 'hybrid', label: t('organizer.hybrid') },
])

function toggleCategory(id: string) {
  if (form.categories.includes(id)) form.categories = form.categories.filter((item) => item !== id)
  else if (form.categories.length < 3) form.categories = [...form.categories, id]
}

function toggleWeekday(day: number) {
  form.weekdays = form.weekdays.includes(day)
    ? form.weekdays.filter((item) => item !== day)
    : [...form.weekdays, day].sort((a, b) => a - b)
}

function localizeError(code: string | undefined): string {
  const map: Record<string, string> = {
    required: t('organizer.form.required'),
    invalid_title: t('organizer.form.required'),
    invalid_description: t('organizer.form.required'),
    must_be_future: t('organizer.form.startFuture'),
    invalid_datetime: t('organizer.form.invalidTime'),
    invalid_timezone: t('organizer.form.invalidTime'),
    unknown_city: t('organizer.form.required'),
    invalid_url: t('organizer.form.invalidUrl'),
    invalid_capacity: t('organizer.form.required'),
    weekdays: t('organizer.form.chooseWeekday'),
    no_occurrences: t('organizer.form.startFuture'),
  }
  return (code && map[code]) || t('organizer.error')
}

async function submit() {
  error.value = ''
  fieldErrors.value = {}
  if (!authenticated.value) {
    await navigateTo({ path: localePath('/login'), query: { redirect: localePath('/organizer/events/new') } })
    return
  }
  if (!isValidIanaZone(form.timezone)) {
    error.value = localizeError('invalid_timezone')
    return
  }
  const startAt = wallClockToIso(form.startLocal, form.timezone)
  if (!startAt) {
    error.value = localizeError('invalid_datetime')
    return
  }
  if (form.categories.length === 0) {
    error.value = t('organizer.form.chooseCategories')
    return
  }
  if (form.recurring && form.frequency === 'weekly' && form.weekdays.length === 0) {
    error.value = t('organizer.form.chooseWeekday')
    return
  }

  const recurrence: RecurrenceRule | null = form.recurring
    ? {
        frequency: form.frequency,
        interval: Math.max(1, Number(form.interval) || 1),
        ...(form.frequency === 'weekly' ? { weekdays: form.weekdays } : {}),
        ...(Number(form.count) > 0 ? { count: Number(form.count) } : {}),
        ...(form.until ? { until: form.until } : {}),
      }
    : null

  busy.value = true
  try {
    const response = await $fetch<{ data: OrganizerEvent }>('/api/v1/me/organizer/events', {
      method: 'POST',
      body: {
        title: form.title.trim(),
        description: form.description.trim(),
        format: form.format,
        city: form.city || null,
        venueText: form.venueText.trim() || null,
        onlineUrl: form.onlineUrl.trim() || null,
        capacity: Number(form.capacity),
        categories: form.categories,
        startAt,
        durationMinutes: Number(form.durationMinutes),
        timezone: form.timezone,
        contentLocale: locale.value === 'en' ? 'en' : 'fa',
        ...(recurrence ? { recurrence } : {}),
      },
    })
    await navigateTo(localePath(`/organizer/events/${response.data.id}`))
  } catch (failure) {
    const details = (failure as { data?: { error?: { details?: { fields?: Record<string, string> } } } })?.data?.error
      ?.details?.fields
    if (details) {
      fieldErrors.value = details
      error.value = localizeError(Object.values(details)[0])
    } else {
      error.value = localizeError(undefined)
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="page-container py-8">
    <nav class="flex items-center gap-1.5 text-xs text-subtle">
      <NuxtLink :to="localePath('/organizer')" class="hover:text-ink">{{ t('organizer.title') }}</NuxtLink>
      <UiAppIcon name="chevron-right" :size="13" class="rtl:rotate-180" />
      <span class="text-muted">{{ t('organizer.newEvent') }}</span>
    </nav>

    <h1 class="mt-3 text-3xl font-black text-ink">{{ t('organizer.newEvent') }}</h1>

    <UiAppEmptyState
      v-if="!sessionPending && !authenticated"
      class="mt-8"
      icon="user"
      :title="t('organizer.signInRequired')"
    >
      <UiAppButton :to="localePath('/login')">{{ t('auth.verify') }}</UiAppButton>
    </UiAppEmptyState>

    <form v-else class="mt-6 grid max-w-3xl gap-5" @submit.prevent="submit">
      <UiAppAlert v-if="error" tone="danger" :title="t('organizer.error')">{{ error }}</UiAppAlert>

      <UiAppInput v-model="form.title" :label="t('organizer.form.title')" required />
      <div class="flex flex-col gap-1.5">
        <label for="description" class="text-sm font-medium text-ink">{{ t('organizer.form.description') }}</label>
        <textarea
          id="description"
          v-model="form.description"
          rows="5"
          class="rounded-md border border-strong bg-raised px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
        />
      </div>

      <div class="grid gap-4 sm:grid-cols-2">
        <UiAppSelect v-model="form.format" :label="t('organizer.form.format')" :options="formatOptions" />
        <UiAppSelect v-model="form.city" :label="t('organizer.form.city')" :options="cityOptions" />
      </div>

      <UiAppInput v-if="needsPlace" v-model="form.venueText" :label="t('organizer.form.venue')" />
      <UiAppInput
        v-if="needsOnline"
        v-model="form.onlineUrl"
        type="text"
        :label="t('organizer.form.onlineUrl')"
        placeholder="https://"
      />

      <div class="grid gap-4 sm:grid-cols-2">
        <UiAppInput v-model="form.capacity" type="text" :label="t('organizer.form.capacity')" />
        <UiAppInput v-model="form.durationMinutes" type="text" :label="t('organizer.form.duration')" />
      </div>

      <fieldset>
        <legend class="mb-2 text-sm font-medium text-ink">{{ t('organizer.form.categories') }}</legend>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="category in categoryOptions"
            :key="category.id"
            type="button"
            class="rounded-pill px-3 py-1.5 text-xs font-semibold ring-1 transition-colors"
            :class="
              form.categories.includes(category.id)
                ? 'bg-brand text-brand-on ring-brand'
                : 'bg-raised text-muted ring-subtle-line hover:text-ink'
            "
            :aria-pressed="form.categories.includes(category.id)"
            @click="toggleCategory(category.id)"
          >
            {{ category.label }}
          </button>
        </div>
      </fieldset>

      <div class="grid gap-4 sm:grid-cols-2">
        <div class="flex flex-col gap-1.5">
          <label for="start" class="text-sm font-medium text-ink">{{ t('organizer.form.startAt') }}</label>
          <input
            id="start"
            v-model="form.startLocal"
            type="datetime-local"
            required
            class="h-11 rounded-md border border-strong bg-raised px-3 text-sm text-ink focus:border-brand focus:outline-none"
          />
        </div>
        <UiAppInput v-model="form.timezone" :label="t('organizer.form.timezone')" placeholder="Asia/Tehran" />
      </div>

      <div class="rounded-lg bg-raised p-4 ring-1 ring-subtle-line/70">
        <label class="flex items-center gap-2 text-sm font-semibold text-ink">
          <input v-model="form.recurring" type="checkbox" class="size-4 rounded border-strong" />
          {{ t('organizer.form.recurring') }}
        </label>

        <div v-if="form.recurring" class="mt-4 grid gap-4 sm:grid-cols-2">
          <UiAppSelect
            v-model="form.frequency"
            :label="t('organizer.frequency')"
            :options="[
              { value: 'daily', label: t('organizer.daily') },
              { value: 'weekly', label: t('organizer.weekly') },
              { value: 'monthly', label: t('organizer.monthly') },
            ]"
          />
          <UiAppInput v-model="form.interval" type="text" :label="t('organizer.interval')" />
          <UiAppInput v-model="form.count" type="text" :label="t('organizer.count')" />
          <div class="flex flex-col gap-1.5">
            <label for="until" class="text-sm font-medium text-ink">{{ t('organizer.until') }}</label>
            <input
              id="until"
              v-model="form.until"
              type="date"
              class="h-11 rounded-md border border-strong bg-raised px-3 text-sm text-ink focus:border-brand focus:outline-none"
            />
          </div>
          <fieldset v-if="form.frequency === 'weekly'" class="sm:col-span-2">
            <legend class="mb-2 text-xs font-semibold text-ink">{{ t('organizer.weekdays') }}</legend>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="day in weekdays"
                :key="day.value"
                type="button"
                class="rounded-pill px-2.5 py-1 text-xs font-semibold ring-1"
                :class="
                  form.weekdays.includes(day.value)
                    ? 'bg-brand text-brand-on ring-brand'
                    : 'bg-raised text-muted ring-subtle-line'
                "
                :aria-pressed="form.weekdays.includes(day.value)"
                @click="toggleWeekday(day.value)"
              >
                {{ day.label }}
              </button>
            </div>
          </fieldset>
        </div>
      </div>

      <div class="flex flex-wrap gap-2">
        <UiAppButton type="submit" :loading="busy" icon="check">{{ t('organizer.form.create') }}</UiAppButton>
        <UiAppButton variant="ghost" :to="localePath('/organizer')">{{ t('common.cancel') }}</UiAppButton>
      </div>
    </form>
  </div>
</template>
