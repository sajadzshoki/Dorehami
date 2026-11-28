<script setup lang="ts">
// One manageable session. Kept as its own component so the parent page does not
// juggle a reactive draft per row (which is where stale `revision` bugs breed).
import type { OccurrenceView } from '~/types/events'
import { isoToWallClock, wallClockToIso } from '~/utils/timezone'

const props = defineProps<{
  occurrence: OccurrenceView
  timezone: string
  busy?: boolean
}>()

const emit = defineEmits<{
  save: [payload: { startsAt: string; endsAt: string; capacity: number; revision: number }]
  cancel: [reason: string]
}>()

const { t, locale } = useI18n()
const parts = computed(() => formatEventDate(props.occurrence.startsAt, locale.value as 'fa' | 'en', props.timezone))

const start = ref(isoToWallClock(props.occurrence.startsAt, props.timezone))
const end = ref(isoToWallClock(props.occurrence.endsAt, props.timezone))
const capacity = ref(String(props.occurrence.capacity))
const reason = ref('')
const confirming = ref(false)

watch(
  () => props.occurrence.revision,
  () => {
    start.value = isoToWallClock(props.occurrence.startsAt, props.timezone)
    end.value = isoToWallClock(props.occurrence.endsAt, props.timezone)
    capacity.value = String(props.occurrence.capacity)
  },
)

function save() {
  const startsAt = wallClockToIso(start.value, props.timezone)
  const endsAt = wallClockToIso(end.value, props.timezone)
  if (!startsAt || !endsAt) return
  emit('save', {
    startsAt,
    endsAt,
    capacity: Number(capacity.value),
    revision: props.occurrence.revision,
  })
}

const cancelled = computed(() => props.occurrence.status === 'cancelled')
</script>

<template>
  <li class="rounded-lg bg-raised p-3 ring-1 ring-subtle-line/70">
    <div class="flex flex-wrap items-center gap-2">
      <UiAppDateBadge
        :date="occurrence.startsAt"
        :time-zone="timezone"
        size="sm"
        :tone="cancelled ? 'paper' : 'soft'"
      />
      <div class="min-w-0 flex-1">
        <p class="text-sm font-bold text-ink">
          {{ parts.weekday }} {{ parts.day }} {{ parts.month }} · {{ parts.time }}
        </p>
        <p class="text-2xs text-muted">
          {{
            cancelled
              ? t('event.cancelledOccurrence')
              : t('event.spotsOf', {
                  registered: formatNumber(occurrence.registeredCount, locale as 'fa' | 'en'),
                  capacity: formatNumber(occurrence.capacity, locale as 'fa' | 'en'),
                })
          }}
          <span v-if="occurrence.individuallyEdited"> · {{ t('organizer.edited') }}</span>
        </p>
      </div>
      <UiAppButton v-if="!cancelled" variant="ghost" size="sm" :disabled="confirming" @click="confirming = true">
        {{ t('organizer.cancelOccurrence') }}
      </UiAppButton>
    </div>

    <div v-if="!cancelled" class="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_5rem_auto]">
      <div class="flex flex-col gap-1">
        <label class="text-2xs font-semibold text-subtle" :for="`start-${occurrence.id}`">{{
          t('organizer.form.startAt')
        }}</label>
        <input
          :id="`start-${occurrence.id}`"
          v-model="start"
          type="datetime-local"
          class="h-9 rounded-md border border-strong bg-raised px-2 text-xs text-ink"
        />
      </div>
      <div class="flex flex-col gap-1">
        <label class="text-2xs font-semibold text-subtle" :for="`end-${occurrence.id}`">{{
          t('organizer.form.endAt')
        }}</label>
        <input
          :id="`end-${occurrence.id}`"
          v-model="end"
          type="datetime-local"
          class="h-9 rounded-md border border-strong bg-raised px-2 text-xs text-ink"
        />
      </div>
      <div class="flex flex-col gap-1">
        <label class="text-2xs font-semibold text-subtle" :for="`cap-${occurrence.id}`">{{
          t('organizer.capacity')
        }}</label>
        <input
          :id="`cap-${occurrence.id}`"
          v-model="capacity"
          type="text"
          inputmode="numeric"
          class="h-9 rounded-md border border-strong bg-raised px-2 text-xs text-ink"
        />
      </div>
      <div class="flex items-end">
        <UiAppButton size="sm" variant="secondary" :loading="busy" @click="save">{{ t('common.save') }}</UiAppButton>
      </div>
    </div>

    <div v-if="confirming && !cancelled" class="mt-3 flex flex-wrap items-end gap-2 rounded-md bg-sunken p-2">
      <div class="min-w-[12rem] flex-1">
        <UiAppInput v-model="reason" :label="t('organizer.cancelReason')" />
      </div>
      <UiAppButton size="sm" variant="secondary" @click="confirming = false">{{ t('common.cancel') }}</UiAppButton>
      <UiAppButton size="sm" icon="close" :loading="busy" @click="emit('cancel', reason.trim())">
        {{ t('organizer.cancelOccurrence') }}
      </UiAppButton>
    </div>
  </li>
</template>
