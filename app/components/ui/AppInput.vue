<script setup lang="ts">
// Text input with an associated label, hint, and error. The error is announced
// (`role="alert"`) and wired through `aria-describedby` / `aria-invalid`, so it
// is never conveyed by colour alone.
const props = withDefaults(
  defineProps<{
    modelValue?: string
    label: string
    /** Explicit id; generated from `useId()` when omitted. */
    id?: string | undefined
    type?: 'text' | 'email' | 'search' | 'tel' | 'password'
    placeholder?: string
    hint?: string
    error?: string
    required?: boolean
    disabled?: boolean
    /** Show a clear button when there is a value. */
    clearable?: boolean
    autocomplete?: string
  }>(),
  {
    modelValue: '',
    type: 'text',
    required: false,
    disabled: false,
    clearable: false,
    autocomplete: 'off',
  },
)

const emit = defineEmits<{ 'update:modelValue': [string] }>()

const uid = useId()
const inputId = computed(() => props.id ?? `input-${uid}`)
const hintId = computed(() => `${inputId.value}-hint`)
const errorId = computed(() => `${inputId.value}-error`)
const describedBy = computed(() => {
  const ids = []
  if (props.hint) ids.push(hintId.value)
  if (props.error) ids.push(errorId.value)
  return ids.length ? ids.join(' ') : undefined
})
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label :for="inputId" class="text-sm font-medium text-ink">
      {{ props.label }}
      <span v-if="props.required" class="text-danger" aria-hidden="true">*</span>
    </label>

    <div class="relative flex items-center">
      <input
        :id="inputId"
        :value="props.modelValue"
        :type="props.type"
        :placeholder="props.placeholder"
        :required="props.required"
        :disabled="props.disabled"
        :autocomplete="props.autocomplete"
        :aria-invalid="props.error ? 'true' : undefined"
        :aria-describedby="describedBy"
        class="h-11 w-full rounded-md border bg-raised px-3 text-base text-ink sm:text-sm placeholder:text-subtle transition-colors duration-[var(--duration-fast)] disabled:cursor-not-allowed disabled:bg-sunken disabled:text-subtle"
        :class="props.error ? 'border-danger' : 'border-strong hover:border-strong focus:border-brand'"
        @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
      />
      <button
        v-if="props.clearable && props.modelValue && !props.disabled"
        type="button"
        class="absolute end-2 grid size-7 place-items-center rounded-sm text-subtle hover:bg-sunken hover:text-ink"
        @click="emit('update:modelValue', '')"
      >
        <UiAppIcon name="close" :size="14" />
        <span class="sr-only">{{ $t('common.clear') }}</span>
      </button>
    </div>

    <p v-if="props.hint && !props.error" :id="hintId" class="text-xs text-subtle">{{ props.hint }}</p>
    <p v-if="props.error" :id="errorId" role="alert" class="text-xs font-medium text-danger">
      {{ props.error }}
    </p>
  </div>
</template>
