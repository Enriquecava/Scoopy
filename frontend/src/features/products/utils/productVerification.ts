import type { Provider, ProviderRow } from '../hooks/useAddProductProvidersStep'
import type { ScreenshotItem } from '../hooks/useProductScreenshotsStep'

export const MAX_PRODUCT_VERIFICATION_ITEMS = 5

export type VerificationResultEntry = {
  position?: number
  provider_id: number
  ssn: string
  screenshot: string | null
  error: string | null
  product_name?: string
  brand_name?: string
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
  return entries.map((entry, index) => ({
    rowId: rows[entry.position ?? index]?.id ?? `result-${index}`,
    providerId: entry.provider_id,
    providerName: providers.find((provider) => provider.id === entry.provider_id)?.name ?? '',
    ssn: entry.ssn,
    screenshotUrl: entry.screenshot,
    error: entry.error,
    productName: entry.product_name,
    brandName: entry.brand_name,
    confirmed: false,
  }))
}

export function getConfirmedProviderProducts(items: ScreenshotItem[]) {
  return items
    .filter((item) => item.confirmed && !item.error)
    .map((item) => ({ provider_id: item.providerId, ssn: item.ssn.trim() }))
}
