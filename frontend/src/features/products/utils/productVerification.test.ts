import { describe, expect, it } from 'vitest'
import type { ProviderRow } from '../hooks/useAddProductProvidersStep'
import type { ScreenshotItem } from '../hooks/useProductScreenshotsStep'
import {
  areProviderRowsValid,
  getConfirmedProviderProducts,
  mapVerificationResults,
} from './productVerification'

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
})
