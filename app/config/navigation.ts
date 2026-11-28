// Navigation is data, not markup: the header, the mobile bottom bar and the
// footer all render the same definitions, so a link can never exist in one place
// and be missing in another. Every entry points at a route that exists in this
// build (AC-P2: no dead buttons, no placeholder links).

export interface NavItem {
  /** i18n message key resolved per locale. */
  labelKey: string
  /** Locale-relative path; `useLocalePath()` prefixes the active locale. */
  to: string
  /** Icon name from the single icon set (app/components/ui/AppIcon.vue). */
  icon: IconKey
}

export type IconKey = import('~/components/ui/AppIcon.vue').IconName

/** Primary destinations. The first three are the mobile tab bar. */
export const primaryNav: NavItem[] = [
  { labelKey: 'nav.discover', to: '/discover', icon: 'discover' },
  { labelKey: 'nav.calendar', to: '/calendar', icon: 'calendar' },
  { labelKey: 'nav.communities', to: '/communities', icon: 'communities' },
]

/** Destinations that only fit the desktop header (and the footer). */
export const secondaryNav: NavItem[] = [
  { labelKey: 'nav.yourEvents', to: '/me/registrations', icon: 'ticket' },
  { labelKey: 'nav.messages', to: '/messages', icon: 'communities' },
  { labelKey: 'nav.organizer', to: '/organizer', icon: 'communities' },
  { labelKey: 'nav.about', to: '/about', icon: 'info' },
  { labelKey: 'nav.help', to: '/help', icon: 'sparkles' },
]

/** Footer link groups. */
export const footerNav: { titleKey: string; items: NavItem[] }[] = [
  {
    titleKey: 'footer.explore',
    items: [
      { labelKey: 'nav.discover', to: '/discover', icon: 'discover' },
      { labelKey: 'nav.calendar', to: '/calendar', icon: 'calendar' },
      { labelKey: 'nav.communities', to: '/communities', icon: 'communities' },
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
