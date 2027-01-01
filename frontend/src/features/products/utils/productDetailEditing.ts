import { apiClient } from '../../../shared/api/client'

export type EditableProviderListing = {
  id: number
  provider_id: string | number
  ssn: string | null
}

export function productDetailUpdatePayload(
  name: string,
  brandId: string,
  categoryId: string,
  providers: EditableProviderListing[],
) {
  return {
    product: {
      name: name.trim(),
      brand_id: brandId || null,
      category_id: categoryId || null,
      providers_products_attributes: providers.map((provider) => ({
        provider_id: provider.provider_id,
        id: provider.id,
        ssn: provider.ssn?.trim() ?? '',
      })),
    },
  }
}

export function presentationPayload(value: string, unitMeasureId: string) {
  return {
    presentation: {
      value: value || null,
      unit_measure_id: unitMeasureId || null,
    },
  }
}

export function listingPresentationPayload(presentationId: string) {
  return { listing: { product_presentation_id: presentationId } }
}

export function persistProductPresentation(
  productId: string | number,
  presentationId: number | null,
  value: string,
  unitMeasureId: string,
) {
  const url = `/products/${productId}/presentations`
  const payload = presentationPayload(value, unitMeasureId)
  return presentationId
    ? apiClient.patch(`${url}/${presentationId}`, payload)
    : apiClient.post(url, payload)
}

export function persistListingPresentation(
  productId: string | number,
  listingId: number,
  presentationId: string,
) {
  return apiClient.patch(
    `/products/${productId}/provider_listings/${listingId}`,
    listingPresentationPayload(presentationId),
  )
}
