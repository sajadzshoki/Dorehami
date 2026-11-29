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
// Home is the only exact-match tab: `/fa` is a prefix of every Persian route, so
// reusing the prefix test here would mark Home as the current page everywhere.
const homeActive = computed(() => route.path.replace(/\/+$/, '') === homeTo.value.replace(/\/+$/, ''))
</script>

<template>
  <nav :aria-label="t('nav.label')" data-bottom-nav="concept-4" class="nav-island fixed inset-x-0 z-40 px-4 lg:hidden">
    <div
      class="relative mx-auto flex h-[var(--layout-bottom-nav)] w-full max-w-[27rem] items-stretch rounded-[calc(var(--radius-pill)+2px)] border border-subtle-line/90 bg-raised shadow-2"
    >
      <!-- The raised home tab. It overlaps the bar's top edge, so it is rendered
           before the strip and given a higher stacking order. -->
      <NuxtLink
        :to="homeTo"
        :aria-current="homeActive ? 'page' : undefined"
        data-nav-item="nav.home"
        class="group absolute start-1/2 top-0 z-10 flex -translate-y-[calc(50%+2px)] -translate-x-1/2 items-center rtl:translate-x-1/2"
        :aria-label="t('nav.home')"
      >
        <span class="relative block">
          <!-- Decorative strokes: two short bars at the tile's physical
               top-right, as in the reference. They are decoration only. -->
          <svg
            class="decorative pointer-events-none absolute -right-[1.75rem] top-3 h-8 w-8 text-brand transition-transform duration-300 ease-[var(--ease-spring)] group-hover:-rotate-6 motion-reduce:transform-none"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M3 21 13 9" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
            <path d="M16 6 21 1" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
          </svg>

          <span
            class="relative grid size-16 place-items-center rounded-[var(--radius-lg)] bg-brand text-brand-on shadow-[var(--shadow-brand)] transition-transform duration-200 ease-[var(--ease-spring)] group-hover:-translate-y-0.5 group-active:scale-95 motion-reduce:transform-none"
          >
            <UiAppIcon name="home" :size="27" :stroke="2" />
          </span>
        </span>
      </NuxtLink>

      <ul class="grid flex-1 grid-cols-5 items-center">
        <li v-for="tab in left" :key="tab.to" class="col-span-1">
          <NuxtLink
            :to="localePath(tab.to)"
            :aria-current="isActive(tab.to) ? 'page' : undefined"
            class="nav-tab"
            :data-nav-item="tab.labelKey"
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
            :data-nav-item="tab.labelKey"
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
  min-block-size: 3.75rem;
  padding-inline: 0;
  border-radius: var(--radius-md);
  color: var(--text-muted);
  /* Longest label is «دورهمی‌های من»; the size tracks the viewport so it stays
     legible at 320px without clipping the label. */
  font-size: clamp(0.5625rem, 2.7vw, 0.6875rem);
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
  /* Weight is deliberately unchanged: bolding on activation can reflow the
     label and make the bar look like it moved. */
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
  letter-spacing: -0.01em;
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
