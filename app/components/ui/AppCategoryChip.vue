<script setup lang="ts">
// A category marker used on cards, filters, and rails. Colour is never the only
// signal: the chip always carries the category's icon *and* its name.
import type { CategoryId } from '~/data/events'

const props = withDefaults(
  defineProps<{
    category: CategoryId
    /** `solid` for filters, `soft` for metadata on cards, `plain` for dense rows. */
    variant?: 'soft' | 'solid' | 'plain'
    size?: 'sm' | 'md'
  }>(),
  { variant: 'soft', size: 'sm' },
)

const { t } = useI18n()
const { categoryMeta } = useCategory()
const meta = computed(() => categoryMeta(props.category))

const sizes = { sm: 'text-2xs', md: 'text-xs' }
</script>

<template>
  <span
    class="inline-flex items-center gap-1.5 rounded-pill font-semibold"
    :class="[
      sizes[props.size],
      props.variant === 'solid' ? 'bg-raised/18 text-current' : '',
      props.variant === 'soft' ? `${meta.bg} ${meta.fg}` : '',
      props.variant === 'plain' ? 'text-muted' : '',
      props.variant === 'soft' || props.variant === 'solid' ? 'px-2.5 py-1' : '',
    ]"
  >
    <UiAppIcon :name="meta.icon" :size="props.size === 'sm' ? 14 : 16" />
    {{ t(meta.labelKey) }}
  </span>
</template>
