<script setup lang="ts">
// The single button primitive. Renders <button>, <a> (internal link), or a plain
// <a> (external), never a div with a click handler — keyboard and screen-reader
// behaviour come from the element itself.
import type { RouteLocationRaw } from 'vue-router'
import type { IconName } from '~/config/navigation'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md' | 'lg'

const props = withDefaults(
  defineProps<{
    variant?: Variant
    size?: Size
    type?: 'button' | 'submit' | 'reset'
    /** Internal route → renders <NuxtLink>. */
    to?: RouteLocationRaw | undefined
    /** External URL → renders <a href>. */
    href?: string
    disabled?: boolean
    loading?: boolean
    block?: boolean
    /** Icon shown before the label (decorative). */
    icon?: IconName
    iconEnd?: IconName
  }>(),
  {
    variant: 'primary',
    size: 'md',
    type: 'button',
    disabled: false,
    loading: false,
    block: false,
  },
)

const emit = defineEmits<{ click: [MouseEvent] }>()

const isDisabled = computed(() => props.disabled || props.loading)
const tag = computed(() => {
  if (props.to) return resolveComponent('NuxtLink')
  if (props.href) return 'a'
  return 'button'
})

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent hover:bg-accent-hover shadow-1',
  secondary: 'bg-raised text-ink border border-strong hover:bg-sunken',
  ghost: 'bg-transparent text-ink hover:bg-sunken',
  danger: 'bg-danger text-canvas hover:opacity-90',
}

const sizes: Record<Size, string> = {
  sm: 'h-9 px-3 text-sm gap-1.5 rounded-sm',
  md: 'h-11 px-4 text-sm gap-2 rounded-md',
  lg: 'h-12 px-6 text-base gap-2 rounded-md',
}
</script>

<template>
  <component
    :is="tag"
    :to="props.to"
    :href="props.href"
    :type="props.to || props.href ? undefined : props.type"
    :disabled="props.to || props.href ? undefined : isDisabled"
    :aria-disabled="isDisabled ? 'true' : undefined"
    :aria-busy="props.loading ? 'true' : undefined"
    :class="[
      'inline-flex select-none items-center justify-center font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
      'disabled:pointer-events-none disabled:opacity-55 aria-disabled:pointer-events-none aria-disabled:opacity-55',
      variants[props.variant],
      sizes[props.size],
      props.block ? 'w-full' : 'w-auto',
    ]"
    @click="emit('click', $event)"
  >
    <UiAppIcon v-if="props.loading" name="spinner" :size="16" />
    <UiAppIcon v-else-if="props.icon" :name="props.icon" :size="16" />
    <slot />
    <UiAppIcon v-if="props.iconEnd" :name="props.iconEnd" :size="16" />
  </component>
</template>
