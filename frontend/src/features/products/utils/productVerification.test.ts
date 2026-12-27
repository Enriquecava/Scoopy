import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ProviderRow } from '../hooks/useAddProductProvidersStep'
import type { ScreenshotItem } from '../hooks/useProductScreenshotsStep'
import {
  areProviderRowsValid,
  deferVerificationRequest,
  getConfirmedProviderProducts,
  getConfirmedDetectedBrands,
  findCatalogBrand,
  getProductBrandName,
  mapVerificationResults,
} from './productVerification'

afterEach(() => vi.useRealTimers())

const amazon: ProviderRow[] = [
  { id: 'row-a', providerId: 1, ssn: 'A-123' },
  { id: 'row-b', providerId: 1, ssn: 'B-456' },
]

describe('product verification wizard rules', () => {
  it('allows the same provider when identifiers differ', () => {
    expect(areProviderRowsValid(amazon)).toBe(true)
  })

  it('rejects repeated exact provider and identifier pairs', () => {
    expect(areProviderRowsValid([
      { id: 'row-a', providerId: 1, ssn: 'A-123' },
      { id: 'row-b', providerId: 1, ssn: ' A-123 ' },
    ])).toBe(false)
  })

  it('requires complete rows and caps the batch at five', () => {
    expect(areProviderRowsValid([{ id: 'empty', providerId: 1, ssn: ' ' }])).toBe(false)
    expect(areProviderRowsValid(Array.from({ length: 6 }, (_, index) => ({
      id: `row-${index}`,
      providerId: 1,
      ssn: `SSN-${index}`,
    })))).toBe(false)
  })

  it('matches duplicate-provider results to their original rows by position', () => {
    const mapped = mapVerificationResults([
      { position: 1, provider_id: 1, ssn: 'B-456', screenshot: '/b.png', error: null, product_name: 'Model B', brand_name: 'Acme' },
      { position: 0, provider_id: 1, ssn: 'A-123', screenshot: '/a.png', error: null, product_name: 'Model A', brand_name: 'Acme' },
    ], amazon, [{ id: 1, name: 'Amazon' }])

    expect(mapped.map((item) => item.rowId)).toEqual(['row-b', 'row-a'])
    expect(mapped.map((item) => item.productName)).toEqual(['Model B', 'Model A'])
    expect(mapped.every((item) => item.providerName === 'Amazon')).toBe(true)
  })

  it('only submits confirmed successful rows, including repeated providers', () => {
    const items: ScreenshotItem[] = [
      { rowId: 'row-a', providerId: 1, providerName: 'Amazon', ssn: ' A-123 ', screenshotUrl: '/a.png', error: null, confirmed: true },
      { rowId: 'row-b', providerId: 1, providerName: 'Amazon', ssn: 'B-456', screenshotUrl: '/b.png', error: null, confirmed: false },
      { rowId: 'row-c', providerId: 2, providerName: 'Druni', ssn: 'C-789', screenshotUrl: null, error: 'verification_failed', confirmed: false },
    ]

    expect(getConfirmedProviderProducts(items)).toEqual([{ provider_id: 1, ssn: 'A-123' }])
  })

  it('only offers brands detected on confirmed successful rows', () => {
    const items: ScreenshotItem[] = [
      { rowId: 'row-a', providerId: 1, providerName: 'Amazon', ssn: 'A-123', screenshotUrl: '/a.png', error: null, brandName: 'Dodot', confirmed: false },
      { rowId: 'row-b', providerId: 2, providerName: 'Carrefour', ssn: 'B-456', screenshotUrl: '/b.png', error: null, brandName: 'DODOT', confirmed: true },
      { rowId: 'row-c', providerId: 3, providerName: 'Primor', ssn: 'C-789', screenshotUrl: '/c.png', error: null, confirmed: true },
      { rowId: 'row-d', providerId: 4, providerName: 'Druni', ssn: 'D-012', screenshotUrl: null, error: 'verification_failed', brandName: 'Druni brand', confirmed: true },
    ]

    expect(getConfirmedDetectedBrands(items)).toEqual(['DODOT'])
  })

  it('cancels the StrictMode effect replay before it can submit twice', () => {
    vi.useFakeTimers()
    const postVerification = vi.fn()

    const cancelFirstEffect = deferVerificationRequest(postVerification)
    cancelFirstEffect()
    deferVerificationRequest(postVerification)
    vi.runOnlyPendingTimers()

    expect(postVerification).toHaveBeenCalledTimes(1)
  })

  it('uses the canonical catalog spelling for accent and case variants', () => {
    expect(findCatalogBrand('  eClAt  ', [{ id: 8, name: 'Éclat' }])).toEqual({ id: 8, name: 'Éclat' })
    expect(getProductBrandName('eclat', [{ id: 8, name: 'Éclat' }], false)).toBe('Éclat')
  })

  it('adds a new brand to the product only after explicit selection', () => {
    expect(getProductBrandName('Timber Ridge', [], false)).toBeUndefined()
    expect(getProductBrandName('Timber Ridge', [], true)).toBe('Timber Ridge')
  })
})
