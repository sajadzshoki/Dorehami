<script setup lang="ts">
// The single button primitive. Renders <button>, <a> (internal link), or a plain
// <a> (external), never a div with a click handler — keyboard and screen-reader
// behaviour come from the element itself.
import type { RouteLocationRaw } from 'vue-router'
import type { IconName } from '~/components/ui/AppIcon.vue'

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

// Fill, not decoration: one solid action colour per view, a quiet secondary, and a
// ghost for tertiary actions. Pressed states scale *down* by 1.5%, which reads as
// touch feedback without moving neighbouring content.
const variants: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent hover:bg-accent-hover active:scale-[0.985] shadow-1',
  secondary: 'bg-raised text-ink ring-1 ring-subtle-line hover:bg-sunken hover:ring-strong active:scale-[0.985]',
  ghost: 'bg-transparent text-ink hover:bg-sunken active:scale-[0.985]',
  danger: 'bg-danger text-white hover:opacity-90 active:scale-[0.985]',
}

const sizes: Record<Size, string> = {
  sm: 'h-9 px-3.5 text-sm gap-1.5 rounded-pill',
  md: 'h-11 px-4 text-sm gap-2 rounded-pill',
  lg: 'h-12 px-6 text-base gap-2 rounded-pill',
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
      'inline-flex select-none items-center justify-center font-semibold transition-all duration-[var(--duration-fast)] ease-[var(--ease-standard)]',
      'disabled:pointer-events-none disabled:opacity-55 aria-disabled:pointer-events-none aria-disabled:opacity-55',
      variants[props.variant],
      sizes[props.size],
      props.block ? 'w-full' : 'w-auto',
    ]"
    @click="emit('click', $event)"
  >
    <UiAppIcon v-if="props.loading" name="spinner" :size="16" class="animate-spin" />
    <UiAppIcon v-else-if="props.icon" :name="props.icon" :size="16" />
    <slot />
    <UiAppIcon v-if="props.iconEnd" :name="props.iconEnd" :size="16" />
  </component>
</template>
