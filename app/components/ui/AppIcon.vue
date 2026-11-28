<script setup lang="ts">
// One icon, one package: Tabler. `@tabler/icons-vue` ships tree-shakeable Vue
// components with a consistent 24px grid and 2px stroke, so every icon in the app
// has the same weight and optical size.
//
// Two families are used deliberately:
//   * outline (default) — navigation, metadata, actions
//   * filled (rare)       — a *selected* bookmark/heart, so state is visible
//     without relying on colour alone.
//
// Decorative by default (`aria-hidden`); pass `label` when the icon is the only
// content of a control.
import {
  IconAdjustmentsHorizontal,
  IconAlertTriangle,
  IconArrowLeft,
  IconArrowRight,
  IconArrowUpLeft,
  IconArrowUpRight,
  IconBallFootball,
  IconBell,
  IconBook,
  IconBookmark,
  IconBookmarkFilled,
  IconBrush,
  IconCalendarEvent,
  IconCalendarMonth,
  IconCalendarPlus,
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconChevronUp,
  IconCircleCheck,
  IconCircleX,
  IconClock,
  IconClockHour4,
  IconCompass,
  IconConfetti,
  IconDeviceDesktop,
  IconDownload,
  IconFilter,
  IconFlame,
  IconHeart,
  IconHeartFilled,
  IconHome,
  IconHomeFilled,
  IconInfoCircle,
  IconLayoutGrid,
  IconLink,
  IconList,
  IconLoader2,
  IconMap2,
  IconMapPin,
  IconMenu2,
  IconMicrophone,
  IconMoon,
  IconMoodSmile,
  IconMusic,
  IconPalette,
  IconPlant,
  IconPlus,
  IconSearch,
  IconSettings,
  IconShare3,
  IconSparkles,
  IconStar,
  IconSun,
  IconTicket,
  IconTrendingUp,
  IconUserCircle,
  IconUsers,
  IconUsersGroup,
  IconWorld,
  IconX,
} from '@tabler/icons-vue'

export type IconName =
  | 'discover'
  | 'calendar'
  | 'calendar-day'
  | 'communities'
  | 'community'
  | 'search'
  | 'filter'
  | 'sliders'
  | 'menu'
  | 'close'
  | 'sun'
  | 'moon'
  | 'system'
  | 'globe'
  | 'chevron-down'
  | 'chevron-up'
  | 'chevron-left'
  | 'chevron-right'
  | 'check'
  | 'alert'
  | 'info'
  | 'sparkles'
  | 'home'
  | 'home-filled'
  | 'arrow-left'
  | 'arrow-right'
  | 'arrow-up-left'
  | 'arrow-up-right'
  | 'spinner'
  | 'user'
  | 'pin'
  | 'clock'
  | 'time'
  | 'ticket'
  | 'heart'
  | 'heart-filled'
  | 'bookmark'
  | 'bookmark-filled'
  | 'share'
  | 'plus'
  | 'star'
  | 'flame'
  | 'trending'
  | 'grid'
  | 'list'
  | 'calendar-plus'
  | 'map'
  | 'link'
  | 'download'
  | 'settings'
  | 'success'
  | 'error'
  | 'confetti'
  | 'music'
  | 'outdoors'
  | 'learning'
  | 'food'
  | 'tech'
  | 'culture'
  | 'sport'
  | 'craft'
  | 'microphone'
  | 'bell'

const props = withDefaults(
  defineProps<{
    name: IconName
    /** Rendered size in px; Tabler's grid is 24, so 16–28 stay crisp. */
    size?: number | string
    /** Stroke width must stay uniform across the interface. */
    stroke?: number
    /** Accessible name; omit for decorative icons. */
    label?: string | undefined
  }>(),
  { size: 20, stroke: 1.75, label: undefined },
)

const icons = {
  discover: IconCompass,
  calendar: IconCalendarMonth,
  'calendar-day': IconCalendarEvent,
  communities: IconUsers,
  community: IconUsersGroup,
  search: IconSearch,
  filter: IconFilter,
  sliders: IconAdjustmentsHorizontal,
  menu: IconMenu2,
  close: IconX,
  sun: IconSun,
  moon: IconMoon,
  system: IconDeviceDesktop,
  globe: IconWorld,
  'chevron-down': IconChevronDown,
  'chevron-up': IconChevronUp,
  'chevron-left': IconChevronLeft,
  'chevron-right': IconChevronRight,
  check: IconCheck,
  alert: IconAlertTriangle,
  info: IconInfoCircle,
  sparkles: IconSparkles,
  home: IconHome,
  'home-filled': IconHomeFilled,
  'arrow-left': IconArrowLeft,
  'arrow-right': IconArrowRight,
  'arrow-up-left': IconArrowUpLeft,
  'arrow-up-right': IconArrowUpRight,
  spinner: IconLoader2,
  user: IconUserCircle,
  pin: IconMapPin,
  clock: IconClock,
  time: IconClockHour4,
  ticket: IconTicket,
  heart: IconHeart,
  'heart-filled': IconHeartFilled,
  bookmark: IconBookmark,
  'bookmark-filled': IconBookmarkFilled,
  share: IconShare3,
  plus: IconPlus,
  star: IconStar,
  flame: IconFlame,
  trending: IconTrendingUp,
  grid: IconLayoutGrid,
  list: IconList,
  'calendar-plus': IconCalendarPlus,
  map: IconMap2,
  link: IconLink,
  download: IconDownload,
  settings: IconSettings,
  success: IconCircleCheck,
  error: IconCircleX,
  confetti: IconConfetti,
  music: IconMusic,
  outdoors: IconPlant,
  learning: IconBook,
  food: IconMoodSmile,
  tech: IconMicrophone,
  culture: IconPalette,
  sport: IconBallFootball,
  craft: IconBrush,
  microphone: IconMicrophone,
  bell: IconBell,
} as const

const component = computed(() => icons[props.name])
</script>

<template>
  <component
    :is="component"
    :size="props.size"
    :stroke-width="props.stroke"
    :aria-hidden="props.label ? undefined : 'true'"
    :aria-label="props.label"
    :role="props.label ? 'img' : undefined"
    class="shrink-0"
  />
</template>
