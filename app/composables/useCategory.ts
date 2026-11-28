// Category lookups for components. Wrapping the config in a composable means the
// template gets `categoryMeta` from Nuxt's auto-import context (a plain module
// export is only available inside `setup`, not in template expressions).
import { categoryMeta as lookup } from '~/config/categories'
import type { CategoryId } from '~/data/events'

export function useCategory() {
  return {
    categoryMeta: (id: CategoryId) => lookup(id),
  }
}
