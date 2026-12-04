import { describe, expect, it } from 'vitest'
import {
  latestPricesByListingPresentation,
  listingPresentationPriceKey,
  normalizePackagePrice,
  priceForHistoryDisplay,
  priceHistoryForPresentation,
} from './priceNormalization'

function presentation(
  value: string,
  dimension: 'mass' | 'volume' | 'count',
  factor: number | string,
  normalizedUnit: string,
) {
  return {
    unit: { value },
    unit_measure: {
      normalization_dimension: dimension,
      normalization_factor: factor,
      normalized_unit: normalizedUnit,
    },
  }
}

describe('normalizePackagePrice', () => {
  it('converts grams to kilograms', () => {
    expect(normalizePackagePrice(2.4, presentation('800', 'mass', '0.001', 'kg'))).toBeCloseTo(3)
  })

  it('converts milliliters to liters', () => {
    expect(normalizePackagePrice(1.25, presentation('250', 'volume', '0.001', 'L'))).toBeCloseTo(5)
  })

  it('normalizes item counts using the configured count label', () => {
    expect(normalizePackagePrice(12, presentation('200', 'count', 1, 'pañal'))).toBeCloseTo(0.06)
  })

  it('returns no normalized price when the measure is unconfigured', () => {
    expect(normalizePackagePrice(4, { unit: { value: '500' }, unit_measure: null })).toBeNull()
  })

  it.each([
    [-1, presentation('500', 'mass', 0.001, 'kg')],
    [2, presentation('0', 'mass', 0.001, 'kg')],
    [2, presentation('500', 'mass', 0, 'kg')],
    [2, presentation('500', 'mass', -0.001, 'kg')],
    [2, presentation('500', 'mass', 'not-a-number', 'kg')],
    [2, presentation('500', 'mass', 0.001, 'g')],
    [2, presentation('250', 'volume', 0.001, 'ml')],
  ])('rejects invalid price or normalization inputs', (price, productPresentation) => {
    expect(normalizePackagePrice(price, productPresentation)).toBeNull()
  })

  it('compares providers with different package sizes using the same normalized unit', () => {
    const halfKiloPrice = normalizePackagePrice(2, presentation('500', 'mass', 0.001, 'kg'))
    const kiloPrice = normalizePackagePrice(3, presentation('1000', 'mass', 0.001, 'kg'))

    expect(halfKiloPrice).toBeCloseTo(4)
    expect(kiloPrice).toBeCloseTo(3)
    expect(kiloPrice).toBeLessThan(halfKiloPrice!)
  })
})

describe('priceForHistoryDisplay', () => {
  it('normalizes prices in the all-presentations view and keeps package prices in a selected presentation', () => {
    const packagePresentation = presentation('800', 'mass', '0.001', 'kg')

    expect(priceForHistoryDisplay(2.4, packagePresentation, true)).toBeCloseTo(3)
    expect(priceForHistoryDisplay(2.4, packagePresentation, false)).toBe(2.4)
  })

  it('keeps the original price when the presentation cannot be normalized', () => {
    expect(priceForHistoryDisplay(4, { unit: null, unit_measure: null }, true)).toBe(4)
  })
})

describe('presentation-scoped history', () => {
  const history = [
    { providers_product_id: 7, product_presentation_id: 101, created_at: '2026-01-02T00:00:00Z', price: 4 },
    { providers_product_id: 7, product_presentation_id: 202, created_at: '2026-01-03T00:00:00Z', price: 6 },
    { providers_product_id: 8, product_presentation_id: 101, created_at: '2026-01-04T00:00:00Z', price: 3 },
    { providers_product_id: null, product_presentation_id: 101, created_at: '2026-01-05T00:00:00Z', price: 2 },
  ]

  it('filters history for one presentation and returns every presentation in the all view', () => {
    expect(priceHistoryForPresentation(history, 101).map((entry) => entry.price)).toEqual([4, 3, 2])
    expect(priceHistoryForPresentation(history, 202).map((entry) => entry.price)).toEqual([6])
    expect(priceHistoryForPresentation(history, null)).toEqual(history)
  })

  it('keeps the latest listing price separate for each presentation', () => {
    const latestPrices = latestPricesByListingPresentation([
      ...history,
      { providers_product_id: 7, product_presentation_id: 101, created_at: '2026-01-06T00:00:00Z', price: 5 },
    ])

    expect(latestPrices.get(listingPresentationPriceKey(7, 101))?.price).toBe(5)
    expect(latestPrices.get(listingPresentationPriceKey(7, 202))?.price).toBe(6)
    expect(latestPrices.has(listingPresentationPriceKey(8, 101))).toBe(true)
  })
})
