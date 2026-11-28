// Navigation is data, not markup: the header, the mobile bottom bar, and the
// footer all render the same definitions, so a link can never exist in one place
// and be missing in another. Every entry points at a route that exists in this
// build (AC-P2: no dead buttons, no placeholder links).

export interface NavItem {
  /** i18n message key resolved per locale. */
  labelKey: string
  /** Locale-relative path; `useLocalePath()` prefixes the active locale. */
  to: string
  /** Icon name from the local icon set (app/components/ui/AppIcon.vue). */
  icon: IconName
}

export type IconName =
  | 'compass'
  | 'calendar'
  | 'users'
  | 'search'
  | 'menu'
  | 'close'
  | 'sun'
  | 'moon'
  | 'globe'
  | 'chevron-down'
  | 'check'
  | 'alert'
  | 'info'
  | 'sparkles'
  | 'arrow-left'
  | 'arrow-right'
  | 'spinner'
  | 'user'

/** Primary destinations, shown in the desktop header and the mobile tab bar. */
export const primaryNav: NavItem[] = [
  { labelKey: 'nav.discover', to: '/discover', icon: 'compass' },
  { labelKey: 'nav.calendar', to: '/calendar', icon: 'calendar' },
  { labelKey: 'nav.communities', to: '/communities', icon: 'users' },
]

/** Destinations that only fit the desktop header (and the footer). */
export const secondaryNav: NavItem[] = [
  { labelKey: 'nav.about', to: '/about', icon: 'info' },
  { labelKey: 'nav.help', to: '/help', icon: 'sparkles' },
]

/** Footer link groups. */
export const footerNav: { titleKey: string; items: NavItem[] }[] = [
  {
    titleKey: 'footer.explore',
    items: [
      { labelKey: 'nav.discover', to: '/discover', icon: 'compass' },
      { labelKey: 'nav.calendar', to: '/calendar', icon: 'calendar' },
      { labelKey: 'nav.communities', to: '/communities', icon: 'users' },
    ],
  },
  {
    titleKey: 'footer.product',
    items: [
      { labelKey: 'nav.about', to: '/about', icon: 'info' },
      { labelKey: 'nav.help', to: '/help', icon: 'sparkles' },
      { labelKey: 'footer.design', to: '/design', icon: 'sparkles' },
    ],
  },
]
