import type { Provider, ProviderRow } from '../hooks/useAddProductProvidersStep'
import type { ScreenshotItem } from '../hooks/useProductScreenshotsStep'

export const MAX_PRODUCT_VERIFICATION_ITEMS = 5

export type CatalogBrand = { id: number; name: string }

export function normalizeBrandName(name: string) {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase().replace(/\s+/g, ' ')
}

export function findCatalogBrand(name: string, brands: CatalogBrand[]) {
  const normalizedName = normalizeBrandName(name)
  if (!normalizedName) return undefined
  return brands.find((brand) => normalizeBrandName(brand.name) === normalizedName)
}

export function getConfirmedDetectedBrands(items: ScreenshotItem[]) {
  const brands = new Map<string, string>()

  items.forEach((item) => {
    if (!item.confirmed || item.error || !item.brandName?.trim()) return

    const name = item.brandName.trim()
    const key = normalizeBrandName(name)
    if (key && !brands.has(key)) brands.set(key, name)
  })

  return [...brands.values()]
}

const PRODUCT_TITLE_IGNORED_WORDS = new Set([
  'a', 'al', 'con', 'de', 'del', 'el', 'en', 'la', 'las', 'los', 'para', 'por', 'sin', 'un', 'una', 'unos', 'unas', 'y',
  'and', 'for', 'in', 'of', 'the', 'to', 'with',
])

function productTitleTokens(value: string) {
  return new Set(
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .split(/\s+/)
      .filter((token) => token && !PRODUCT_TITLE_IGNORED_WORDS.has(token)),
  )
}

export function productTitlesAreSimilar(savedName: string, detectedName?: string) {
  if (!detectedName?.trim()) return false

  const savedTokens = productTitleTokens(savedName)
  const detectedTokens = productTitleTokens(detectedName)
  if (savedTokens.size === 0 || detectedTokens.size === 0) return false

  const sharedTokens = [...savedTokens].filter((token) => detectedTokens.has(token)).length
  return sharedTokens / savedTokens.size >= 0.6
}

export function getProductBrandName(name: string, brands: CatalogBrand[], addNewBrand: boolean) {
  const catalogBrand = findCatalogBrand(name, brands)
  if (catalogBrand) return catalogBrand.name
  return addNewBrand && name.trim() ? name.trim() : undefined
}

export function deferVerificationRequest(callback: () => void) {
  const timer = setTimeout(callback, 0)
  return () => clearTimeout(timer)
}

export type VerificationResultEntry = {
  position?: number
  provider_id: number | string
  ssn: string
  screenshot: string | null
  error: string | null
  product_name?: string
  brand_name?: string
}

export type ProductIdentityReview = {
  brandConflictItems: ScreenshotItem[]
  missingBrandItems: ScreenshotItem[]
  titleReviewItems: ScreenshotItem[]
  confirmationKey: string
}

export function reviewProductIdentity(
  savedName: string,
  selectedBrandName: string,
  items: ScreenshotItem[],
  brandCatalog: CatalogBrand[],
): ProductIdentityReview {
  const selectedItems = items.filter((item) => item.confirmed && !item.error)
  const canonicalBrandKey = (name: string) => {
    const catalogBrand = findCatalogBrand(name, brandCatalog)
    return normalizeBrandName(catalogBrand?.name ?? name)
  }
  const selectedBrandKey = selectedBrandName ? canonicalBrandKey(selectedBrandName) : ''
  const brandConflictItems = selectedBrandKey
    ? selectedItems.filter((item) => item.brandName?.trim() && canonicalBrandKey(item.brandName) !== selectedBrandKey)
    : []
  const missingBrandItems = selectedItems.filter((item) => !item.brandName?.trim())
  const titleReviewItems = selectedItems.filter((item) => !productTitlesAreSimilar(savedName, item.productName))
  const selectedItemKeys = selectedItems
    .map((item) => JSON.stringify([
      item.rowId,
      [...productTitleTokens(item.productName ?? '')].sort(),
      canonicalBrandKey(item.brandName ?? ''),
    ]))
    .sort()
  const confirmationKey = JSON.stringify([
    [...productTitleTokens(savedName)].sort(),
    selectedBrandKey,
    selectedItemKeys,
  ])

  return { brandConflictItems, missingBrandItems, titleReviewItems, confirmationKey }
}

export function areProviderRowsValid(rows: ProviderRow[]) {
  return rows.length > 0 &&
    rows.length <= MAX_PRODUCT_VERIFICATION_ITEMS &&
    rows.every((row) => row.providerId !== null && row.ssn.trim().length > 0) &&
    new Set(rows.map((row) => `${row.providerId}:${row.ssn.trim()}`)).size === rows.length
}

export function mapVerificationResults(
  entries: VerificationResultEntry[],
  rows: ProviderRow[],
  providers: Provider[],
): ScreenshotItem[] {
  return entries.map((entry, index) => {
    const providerId = Number(entry.provider_id)
    const provider = providers.find((candidate) => Number(candidate.id) === providerId)

    return {
      rowId: rows[entry.position ?? index]?.id ?? `result-${index}`,
      providerId,
      providerName: provider?.name ?? PROVIDER_NAME_BY_ID[providerId] ?? '',
      ssn: entry.ssn,
      screenshotUrl: entry.screenshot,
      error: entry.error,
      productName: entry.product_name,
      brandName: entry.brand_name,
      confirmed: false,
    }
  })
}

const PROVIDER_NAME_BY_ID: Record<number, string> = {
  1: 'Amazon',
  2: 'Carrefour',
  3: 'Primor',
  4: 'Druni',
  5: 'El corte ingles',
}

export function getConfirmedProviderProducts(items: ScreenshotItem[]) {
  return items
    .filter((item) => item.confirmed && !item.error)
    .map((item) => ({ provider_id: item.providerId, ssn: item.ssn.trim() }))
}
