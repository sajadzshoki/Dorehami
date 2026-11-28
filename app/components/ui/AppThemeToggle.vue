<script setup lang="ts">
// Theme control. Cycles light → dark → system so all three are reachable from one
// real button, and names the current state in its accessible label and title.
const { t } = useI18n()
const colorMode = useColorMode()

const order = ['light', 'dark', 'system'] as const
type Preference = (typeof order)[number]

const preference = computed<Preference>({
  get: () => (order.includes(colorMode.preference as Preference) ? (colorMode.preference as Preference) : 'light'),
  set: (value) => {
    colorMode.preference = value
  },
})

const icon = computed<'sun' | 'moon' | 'globe'>(() =>
  preference.value === 'dark' ? 'moon' : preference.value === 'system' ? 'globe' : 'sun',
)
const label = computed(() => t(`theme.${preference.value}`))

function cycle() {
  const index = order.indexOf(preference.value)
  preference.value = order[(index + 1) % order.length] ?? 'light'
}
</script>

<template>
  <button
    type="button"
    class="grid size-10 place-items-center rounded-pill text-muted transition-colors hover:bg-sunken hover:text-ink"
    :aria-label="t('common.switchTheme', { theme: label })"
    :title="label"
    @click="cycle"
  >
    <UiAppIcon :name="icon" :size="18" />
  </button>
</template>
