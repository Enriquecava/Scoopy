import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '../../../shared/api/client'
import {
  listingPresentationPayload,
  presentationPayload,
  persistListingPresentation,
  persistProductPresentation,
  productDetailUpdatePayload,
} from './productDetailEditing'

afterEach(() => vi.restoreAllMocks())

describe('product detail editing payloads', () => {
  it('saves the product name, brand, category and provider identifiers together', () => {
    expect(productDetailUpdatePayload('  Champú  ', '3', '8', [
      { id: 41, provider_id: 2, ssn: ' ASIN-1 ' },
    ])).toEqual({
      product: {
        name: 'Champú',
        brand_id: '3',
        category_id: '8',
        providers_products_attributes: [
          { id: 41, provider_id: 2, ssn: 'ASIN-1' },
        ],
      },
    })
  })

  it('sends null for an unset brand, category or presentation measurement', () => {
    expect(productDetailUpdatePayload('Producto', '', '', [])).toEqual({
      product: {
        name: 'Producto',
        brand_id: null,
        category_id: null,
        providers_products_attributes: [],
      },
    })
    expect(presentationPayload('', '')).toEqual({
      presentation: { value: null, unit_measure_id: null },
    })
  })

  it('builds the existing presentation update and offer reassignment request bodies', () => {
    expect(presentationPayload('240', '6')).toEqual({
      presentation: { value: '240', unit_measure_id: '6' },
    })
    expect(listingPresentationPayload('22')).toEqual({
      listing: { product_presentation_id: '22' },
    })
  })

  it('updates existing presentations and creates new ones through their current endpoints', async () => {
    const patch = vi.spyOn(apiClient, 'patch').mockResolvedValue({ data: {} } as never)
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: {} } as never)

    await persistProductPresentation('p-1', 21, '240', '6')
    await persistProductPresentation('p-1', null, '348', '6')

    expect(patch).toHaveBeenCalledWith('/products/p-1/presentations/21', {
      presentation: { value: '240', unit_measure_id: '6' },
    })
    expect(post).toHaveBeenCalledWith('/products/p-1/presentations', {
      presentation: { value: '348', unit_measure_id: '6' },
    })
  })

  it('reassigns an offer to the selected presentation through the existing endpoint', async () => {
    const patch = vi.spyOn(apiClient, 'patch').mockResolvedValue({ data: {} } as never)

    await persistListingPresentation('p-1', 41, '22')

    expect(patch).toHaveBeenCalledWith('/products/p-1/provider_listings/41', {
      listing: { product_presentation_id: '22' },
    })
  })
})
