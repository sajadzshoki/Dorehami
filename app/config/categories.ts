// Category identity lives in one place: the i18n key, the icon, and the pair of
// CSS custom properties that colour it. Components read from here, so adding a
// category never means hunting through templates.
import type { IconName } from '~/components/ui/AppIcon.vue'
import type { CategoryId } from '~/data/events'

export interface CategoryMeta {
  id: CategoryId
  /** i18n label key. */
  labelKey: string
  descriptionKey: string
  icon: IconName
  /** Foreground token name (used as `text-cat-*`). */
  fg: string
  /** Soft background token name (used as `bg-cat-*-soft`). */
  bg: string
  /** Raw hue for SVG strokes and decorative marks. */
  hue: string
}

export const categories: CategoryMeta[] = [
  {
    id: 'music',
    labelKey: 'category.music',
    descriptionKey: 'category.musicDesc',
    icon: 'music',
    fg: 'text-cat-music',
    bg: 'bg-cat-music-soft',
    hue: 'var(--cat-music-fg)',
  },
  {
    id: 'outdoors',
    labelKey: 'category.outdoors',
    descriptionKey: 'category.outdoorsDesc',
    icon: 'outdoors',
    fg: 'text-cat-outdoors',
    bg: 'bg-cat-outdoors-soft',
    hue: 'var(--cat-outdoors-fg)',
  },
  {
    id: 'learning',
    labelKey: 'category.learning',
    descriptionKey: 'category.learningDesc',
    icon: 'learning',
    fg: 'text-cat-learning',
    bg: 'bg-cat-learning-soft',
    hue: 'var(--cat-learning-fg)',
  },
  {
    id: 'food',
    labelKey: 'category.food',
    descriptionKey: 'category.foodDesc',
    icon: 'food',
    fg: 'text-cat-food',
    bg: 'bg-cat-food-soft',
    hue: 'var(--cat-food-fg)',
  },
  {
    id: 'tech',
    labelKey: 'category.tech',
    descriptionKey: 'category.techDesc',
    icon: 'tech',
    fg: 'text-cat-tech',
    bg: 'bg-cat-tech-soft',
    hue: 'var(--cat-tech-fg)',
  },
  {
    id: 'culture',
    labelKey: 'category.culture',
    descriptionKey: 'category.cultureDesc',
    icon: 'culture',
    fg: 'text-cat-culture',
    bg: 'bg-cat-culture-soft',
    hue: 'var(--cat-culture-fg)',
  },
  {
    id: 'sport',
    labelKey: 'category.sport',
    descriptionKey: 'category.sportDesc',
    icon: 'sport',
    fg: 'text-cat-sport',
    bg: 'bg-cat-sport-soft',
    hue: 'var(--cat-sport-fg)',
  },
  {
    id: 'craft',
    labelKey: 'category.craft',
    descriptionKey: 'category.craftDesc',
    icon: 'craft',
    fg: 'text-cat-craft',
    bg: 'bg-cat-craft-soft',
    hue: 'var(--cat-craft-fg)',
  },
]

const byId = new Map(categories.map((category) => [category.id, category]))

export const categoryMeta = (id: CategoryId): CategoryMeta => byId.get(id) ?? categories[0]!
