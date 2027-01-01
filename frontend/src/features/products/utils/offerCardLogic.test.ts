import { describe, expect, it } from 'vitest'
import { bestPriceOfferIds, presentationsWithOffers } from './offerCardLogic'

describe('offer card filters and best price', () => {
  it('only offers presentation filters represented by an available offer', () => {
    const presentations = [{ id: 1 }, { id: 2 }, { id: 3 }]
    const offers = [
      { product_presentation_id: 2 },
      { product_presentation_id: 2 },
      { product_presentation_id: 3 },
    ]

    expect(presentationsWithOffers(presentations, offers)).toEqual([{ id: 2 }, { id: 3 }])
  })

  it('selects the lowest normalized price when active normalized offers exist', () => {
    const best = bestPriceOfferIds([
      { id: 'large', packagePrice: 43.9, normalizedPrice: 17.56, normalizedUnit: 'L', currency: 'EUR', active: true },
      { id: 'small', packagePrice: 4.99, normalizedPrice: 49.9, normalizedUnit: 'L', currency: 'EUR', active: true },
      { id: 'unitless', packagePrice: 1.99, normalizedPrice: null, normalizedUnit: null, currency: 'EUR', active: true },
      { id: 'inactive', packagePrice: 1, normalizedPrice: 10, normalizedUnit: 'L', currency: 'EUR', active: false },
    ])

    expect([...best]).toEqual(['large'])
  })

  it('falls back to total price only when no active offer has a normalized unit', () => {
    const best = bestPriceOfferIds([
      { id: 'amazon', packagePrice: 5.5, normalizedPrice: null, normalizedUnit: null, currency: 'EUR', active: true },
      { id: 'carrefour', packagePrice: 4.99, normalizedPrice: null, normalizedUnit: null, currency: 'EUR', active: true },
      { id: 'unavailable', packagePrice: 1, normalizedPrice: null, normalizedUnit: null, currency: 'EUR', active: false },
    ])

    expect([...best]).toEqual(['carrefour'])
  })

  it('marks tied comparable offers as best price', () => {
    const best = bestPriceOfferIds([
      { id: 'amazon', packagePrice: 2.5, normalizedPrice: 2.5, normalizedUnit: 'L', currency: 'EUR', active: true },
      { id: 'carrefour', packagePrice: 2.5, normalizedPrice: 2.5 + 1e-10, normalizedUnit: 'l', currency: 'eur', active: true },
      { id: 'other', packagePrice: 3, normalizedPrice: 3, normalizedUnit: 'L', currency: 'EUR', active: true },
    ])

    expect([...best].sort()).toEqual(['amazon', 'carrefour'])
  })
})
