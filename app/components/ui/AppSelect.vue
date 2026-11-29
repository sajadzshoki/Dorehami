<script setup lang="ts">
// A native <select>: the platform already ships correct keyboard behaviour,
// screen-reader semantics, and mobile pickers. Custom listboxes are not worth
// re-implementing for the shell.
export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    modelValue?: string
    label: string
    /** Explicit id; generated from `useId()` when omitted. */
    id?: string | undefined
    options: SelectOption[]
    hint?: string
    error?: string
    disabled?: boolean
    required?: boolean
    /** Hide the visible label but keep it for assistive tech. */
    hideLabel?: boolean
  }>(),
  {
    modelValue: '',
    disabled: false,
    required: false,
  },
)

const emit = defineEmits<{ 'update:modelValue': [string] }>()
const uid = useId()
const selectId = computed(() => props.id ?? `select-${uid}`)
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label :for="selectId" :class="props.hideLabel ? 'sr-only' : 'text-sm font-medium text-ink'">{{
      props.label
    }}</label>
    <div class="relative">
      <select
        :id="selectId"
        :value="props.modelValue"
        :disabled="props.disabled"
        :required="props.required"
        :aria-invalid="props.error ? 'true' : undefined"
        class="h-11 w-full appearance-none rounded-md border border-subtle-line bg-raised ps-4 pe-9 text-base text-ink sm:text-sm transition-colors duration-[var(--duration-fast)] hover:border-strong focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] disabled:cursor-not-allowed disabled:bg-sunken disabled:text-subtle"
        @change="emit('update:modelValue', ($event.target as HTMLSelectElement).value)"
      >
        <option v-for="option in props.options" :key="option.value" :value="option.value" :disabled="option.disabled">
          {{ option.label }}
        </option>
      </select>
      <UiAppIcon
        name="chevron-down"
        :size="16"
        class="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-subtle"
      />
    </div>
    <p v-if="props.hint" class="text-xs text-subtle">{{ props.hint }}</p>
    <p v-if="props.error" role="alert" class="text-xs font-medium text-danger">{{ props.error }}</p>
  </div>
</template>
