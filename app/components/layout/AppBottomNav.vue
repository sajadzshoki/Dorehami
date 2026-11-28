<script setup lang="ts">
// Mobile primary navigation — a floating, five-slot bar with the home tab raised
// out of it (Concept 4):
//
//   [my events] [communities] ( home ) [calendar] [discover]
//
// Details that matter:
//   * The bar is an island, not an edge-to-edge strip: it floats `--layout-float`
//     above the safe area, so the page keeps its full height and the home button
//     can break the silhouette without being clipped.
//   * Reading order follows the locale (RTL in Persian), because the list is a
//     normal flex row inside `<nav dir>` inherited from `<html>`.
//   * The base height and the raised button use the *same* composition on both
//     breakpoints; desktop only widens the island (a stretched phone bar at
//     1240px would look like a bug), it is not a separate component.
//   * State is threefold: filled-surface button, bolder label, and `aria-current`.
//     Colour is never the only signal.
//   * The two red strokes beside the home button are decoration only
//     (`aria-hidden`, `pointer-events-none`), and they stay put when the visitor
//     asks for reduced motion.
type IconName = import('~/components/ui/AppIcon.vue').IconName

const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()

interface Tab {
  labelKey: string
  to: string
  /** Icon shown when the tab is not the home tab. */
  icon: IconName
}

const isActive = (to: string) => route.path === localePath(to) || route.path.startsWith(`${localePath(to)}/`)

// Order is authored, not derived: the home tab must sit in the middle so it can be
// the raised one, whatever the icon set calls the other four.
const left: Tab[] = [
  { labelKey: 'nav.yourEvents', to: '/app', icon: 'user' },
  { labelKey: 'nav.communities', to: '/communities', icon: 'communities' },
]

const right: Tab[] = [
  { labelKey: 'nav.calendar', to: '/calendar', icon: 'calendar' },
  { labelKey: 'nav.discover', to: '/discover', icon: 'discover' },
]

// `start-1/2` pins the home tab to the middle in reading order; the negative
// translate then splits both ways (`translate-x` flips sign under RTL).
const homeTo = computed(() => localePath('/'))
const homeActive = computed(() => isActive('/'))
</script>

<template>
  <nav :aria-label="t('nav.label')" class="nav-island fixed inset-x-0 z-40 px-3 md:hidden">
    <div
      class="relative mx-auto flex h-[var(--layout-bottom-nav)] w-full max-w-[26rem] items-stretch rounded-[calc(var(--radius-pill)+2px)] border border-subtle-line bg-raised shadow-2"
    >
      <!-- The raised home tab. It overlaps the bar's top edge, so it is rendered
           before the strip and given a higher stacking order. -->
      <NuxtLink
        :to="homeTo"
        :aria-current="homeActive ? 'page' : undefined"
        class="group absolute start-1/2 top-0 z-10 flex -translate-y-[calc(50%+2px)] flex-col items-center gap-1 -translate-x-1/2 rtl:translate-x-1/2"
        :aria-label="t('nav.home')"
      >
        <span class="relative block">
          <!-- Decorative strokes: two short bars off the top-right of the tile. -->
          <svg
            class="decorative pointer-events-none absolute -end-1 -top-2 h-4 w-4 text-brand transition-transform duration-300 ease-[var(--ease-spring)] group-hover:-rotate-6 motion-reduce:transform-none"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M4 8.5 6.2 5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
            <path d="M8.6 3.2 9.9 0.6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
          </svg>

          <span
            class="grid size-[3.25rem] place-items-center rounded-[1.1rem] bg-brand text-brand-on shadow-[0_6px_14px_rgb(var(--shadow-color)/0.22)] transition-transform duration-200 ease-[var(--ease-spring)] group-hover:-translate-y-1 group-active:scale-95 motion-reduce:transform-none"
          >
            <UiAppIcon name="home" :size="25" :stroke="1.9" />
          </span>
        </span>
        <span
          class="text-[0.6rem] leading-none"
          :class="homeActive ? 'font-extrabold text-brand-strong' : 'font-semibold text-muted'"
        >
          {{ t('nav.home') }}
        </span>
      </NuxtLink>

      <ul class="grid flex-1 grid-cols-5 items-center">
        <li v-for="tab in left" :key="tab.to" class="col-span-1">
          <NuxtLink
            :to="localePath(tab.to)"
            :aria-current="isActive(tab.to) ? 'page' : undefined"
            class="nav-tab"
            :class="isActive(tab.to) ? 'nav-tab-active' : ''"
          >
            <span class="nav-icon" :class="isActive(tab.to) ? 'bg-brand-soft text-brand-strong' : ''">
              <UiAppIcon :name="tab.icon" :size="21" :stroke="isActive(tab.to) ? 2 : 1.7" />
            </span>
            <span class="nav-label">{{ t(tab.labelKey) }}</span>
          </NuxtLink>
        </li>

        <!-- The middle column is the home tab's footprint; the link itself is
             absolutely positioned above so it can exceed the bar. -->
        <li class="col-span-1" aria-hidden="true" />

        <li v-for="tab in right" :key="tab.to" class="col-span-1">
          <NuxtLink
            :to="localePath(tab.to)"
            :aria-current="isActive(tab.to) ? 'page' : undefined"
            class="nav-tab"
            :class="isActive(tab.to) ? 'nav-tab-active' : ''"
          >
            <span class="nav-icon" :class="isActive(tab.to) ? 'bg-brand-soft text-brand-strong' : ''">
              <UiAppIcon :name="tab.icon" :size="21" :stroke="isActive(tab.to) ? 2 : 1.7" />
            </span>
            <span class="nav-label">{{ t(tab.labelKey) }}</span>
          </NuxtLink>
        </li>
      </ul>
    </div>
  </nav>
</template>

<style scoped>
/* `bottom` rather than an arbitrary utility: the value mixes `env()` and a token,
   which does not survive a class-name escape cleanly. */
.nav-island {
  bottom: calc(env(safe-area-inset-bottom, 0px) + var(--layout-float));
}

/* A tab is an icon over a label in a 56px-tall cell; the whole cell is the hit
   area, so the smallest target is ~56×56 on a 320px screen. */
.nav-tab {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.125rem;
  min-block-size: 3.5rem;
  padding-inline: 0.125rem;
  border-radius: var(--radius-md);
  color: var(--text-muted);
  /* Longest label is «دورهمی‌های من»; at 320px a fixed 9.6px would truncate it, so
     the size tracks the viewport between 8px and 9.6px instead. */
  font-size: clamp(0.5rem, 2.55vw, 0.6rem);
  line-height: 1;
  font-weight: 600;
  text-align: center;
  transition:
    color var(--duration-fast) var(--ease-standard),
    transform var(--duration-fast) var(--ease-standard);
}

.nav-tab:active {
  transform: scale(0.96);
}

.nav-tab-active {
  color: var(--text-primary);
  font-weight: 800;
}

/* The soft pill behind the icon is the stable part of the active state: it does
   not shift the label, so switching tabs does not move the text. */
.nav-icon {
  display: grid;
  place-items: center;
  inline-size: 2rem;
  block-size: 1.5rem;
  border-radius: var(--radius-pill);
  transition:
    background-color var(--duration-base) var(--ease-standard),
    color var(--duration-base) var(--ease-standard);
}

.nav-label {
  max-inline-size: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (prefers-reduced-motion: reduce) {
  .nav-tab,
  .nav-icon {
    transition: none;
  }
  .nav-tab:active {
    transform: none;
  }
}
</style>
