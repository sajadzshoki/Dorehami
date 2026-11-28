/** AC-P4 search tests: canonical Persian forms must match each other. */
import { describe, expect, it } from 'vitest'
import { buildSearchText, normalizeSearch, searchTerms } from '../../server/services/events/search'

describe('search normalization', () => {
  it('unifies Arabic and Persian yeh/kaf', () => {
    expect(normalizeSearch('كوه')).toBe(normalizeSearch('کوه'))
    expect(normalizeSearch('علي')).toBe(normalizeSearch('علی'))
  })

  it('turns ZWNJ into a space and strips diacritics', () => {
    expect(normalizeSearch('طبیعت\u200cگردی')).toBe('طبیعت گردی')
    expect(normalizeSearch('کِتاب')).toBe('کتاب')
  })

  it('normalizes Arabic alef forms and Persian digits', () => {
    expect(normalizeSearch('آب')).toBe('اب')
    expect(normalizeSearch('۱۲۳')).toBe('123')
  })

  it('builds AND-able terms and ignores an empty query', () => {
    expect(searchTerms('کوه   تهران')).toEqual(['کوه', 'تهران'])
    expect(searchTerms('   ')).toEqual([])
    expect(buildSearchText('کوه\u200cنوردی', null, 'Tehran')).toBe('کوه نوردی tehran')
  })
})
