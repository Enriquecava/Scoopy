export type PresentationOfferReference = { product_presentation_id: number }
export type OfferPriceCandidate = {
  id: string
  packagePrice: number | null
  normalizedPrice: number | null
  normalizedUnit: string | null
  currency: string
  active: boolean
}

export function presentationsWithOffers<Presentation extends { id: number }>(
  presentations: readonly Presentation[],
  offers: readonly PresentationOfferReference[],
) {
  const offeredPresentationIds = new Set(offers.map((offer) => offer.product_presentation_id))
  return presentations.filter((presentation) => offeredPresentationIds.has(presentation.id))
}

export function bestPriceOfferIds(offers: readonly OfferPriceCandidate[]) {
  const activeOffers = offers.filter((offer) => offer.active)
  const normalizedOffers = activeOffers.filter((offer) => (
    offer.normalizedPrice !== null &&
    Number.isFinite(offer.normalizedPrice) &&
    offer.normalizedPrice >= 0 &&
    Boolean(offer.normalizedUnit?.trim())
  ))
  const candidates = normalizedOffers.length > 0
    ? normalizedOffers
    : activeOffers.filter((offer) => (
      offer.packagePrice !== null &&
      Number.isFinite(offer.packagePrice) &&
      offer.packagePrice >= 0
    ))
  const comparableGroups = new Map<string, OfferPriceCandidate[]>()

  candidates.forEach((offer) => {
    const usesNormalizedPrice = normalizedOffers.length > 0
    const key = usesNormalizedPrice
      ? `${offer.currency.toUpperCase()}:${offer.normalizedUnit?.trim().toLowerCase()}`
      : `total:${offer.currency.toUpperCase()}`
    const group = comparableGroups.get(key) ?? []
    group.push(offer)
    comparableGroups.set(key, group)
  })

  const bestOfferIds = new Set<string>()
  comparableGroups.forEach((group) => {
    if (group.length < 2) return
    const lowestPrice = Math.min(...group.map((offer) => normalizedOffers.length > 0
      ? offer.normalizedPrice as number
      : offer.packagePrice as number))
    group.forEach((offer) => {
      const price = normalizedOffers.length > 0 ? offer.normalizedPrice as number : offer.packagePrice as number
      if (Math.abs(price - lowestPrice) <= 1e-9) {
        bestOfferIds.add(offer.id)
      }
    })
  })

  return bestOfferIds
}
