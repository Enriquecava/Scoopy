export type NormalizablePresentation = {
  unit: { value: string } | null
  unit_measure: {
    normalization_dimension: 'mass' | 'volume' | 'count' | null
    normalization_factor: number | string | null
    normalized_unit: string | null
  } | null
}

export type PresentationPriceHistoryIdentity = {
  created_at: string
  providers_product_id: number | null
  product_presentation_id: number
}

export function normalizePackagePrice(price: number, presentation: NormalizablePresentation | undefined) {
  const quantity = Number(presentation?.unit?.value)
  const measure = presentation?.unit_measure
  const factor = Number(measure?.normalization_factor)
  const normalizedUnit = measure?.normalized_unit?.trim()

  if (
    !Number.isFinite(price) ||
    price < 0 ||
    !measure?.normalization_dimension ||
    !normalizedUnit ||
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    !Number.isFinite(factor) ||
    factor <= 0
  ) {
    return null
  }

  if (
    (measure.normalization_dimension === 'mass' && normalizedUnit !== 'kg') ||
    (measure.normalization_dimension === 'volume' && normalizedUnit !== 'L')
  ) {
    return null
  }

  const comparableQuantity = quantity * factor
  if (!Number.isFinite(comparableQuantity) || comparableQuantity <= 0) {
    return null
  }

  const normalizedPrice = price / comparableQuantity
  return Number.isFinite(normalizedPrice) ? normalizedPrice : null
}

export function priceForHistoryDisplay(
  price: number,
  presentation: NormalizablePresentation | undefined,
  normalize: boolean,
) {
  if (!normalize) {
    return price
  }

  return normalizePackagePrice(price, presentation) ?? price
}

export function priceHistoryForPresentation<T extends { product_presentation_id: number }>(
  history: readonly T[],
  presentationId: number | null,
) {
  return presentationId === null
    ? [...history]
    : history.filter((entry) => entry.product_presentation_id === presentationId)
}

export function listingPresentationPriceKey(listingId: number, presentationId: number) {
  return `${listingId}:${presentationId}`
}

export function latestPricesByListingPresentation<T extends PresentationPriceHistoryIdentity>(
  history: readonly T[],
) {
  const latestPrices = new Map<string, T>()

  ;[...history]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .forEach((entry) => {
      if (entry.providers_product_id === null) {
        return
      }

      const key = listingPresentationPriceKey(entry.providers_product_id, entry.product_presentation_id)
      if (!latestPrices.has(key)) {
        latestPrices.set(key, entry)
      }
    })

  return latestPrices
}
