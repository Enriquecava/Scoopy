import { useCallback, useEffect, useRef, useState } from 'react'
import { apiClient } from '../../../shared/api/client'
import type { Provider, ProviderRow } from './useAddProductProvidersStep'
import { deferVerificationRequest, findCatalogBrand, getConfirmedDetectedBrands, getProductBrandName, mapVerificationResults, normalizeBrandName, type CatalogBrand, type VerificationResultEntry } from '../utils/productVerification'

export type ScreenshotItem = {
  rowId: string
  providerId: number
  providerName: string
  ssn: string
  screenshotUrl: string | null
  error: string | null
  productName?: string
  brandName?: string
  confirmed: boolean
}

type VerificationBatchResponse = {
  status: 'pending' | 'processing' | 'completed' | 'failed'
  data?: VerificationResultEntry[]
  error?: string | null
}

const VERIFICATION_POLL_INTERVAL_MS = 1000
const VERIFICATION_MAX_POLLS = 180

function wait(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timeoutId: { current?: number } = {}
    const cleanup = () => {
      signal.removeEventListener('abort', abort)
    }
    const resolveTimeout = () => {
      cleanup()
      resolve()
    }
    const abort = () => {
      if (timeoutId.current !== undefined) {
        window.clearTimeout(timeoutId.current)
      }
      cleanup()
      reject(new DOMException('Verification polling was cancelled', 'AbortError'))
    }

    if (signal.aborted) {
      abort()
      return
    }

    signal.addEventListener('abort', abort, { once: true })
    timeoutId.current = window.setTimeout(resolveTimeout, milliseconds)
  })
}

async function waitForVerification(batchId: number, signal: AbortSignal): Promise<VerificationBatchResponse> {
  for (let attempt = 0; attempt < VERIFICATION_MAX_POLLS; attempt += 1) {
    const response = await apiClient.get(`/products/verification_batches/${batchId}`, { signal })
    const payload = response.data as VerificationBatchResponse

    if (payload.status === 'completed' || payload.status === 'failed') {
      return payload
    }

    await wait(VERIFICATION_POLL_INTERVAL_MS, signal)
  }

  throw new Error('Verification timed out')
}

export function useProductScreenshotsStep({
  active,
  rows,
  providers,
}: {
  active: boolean
  rows: ProviderRow[]
  providers: Provider[]
}) {
  const [items, setItems] = useState<ScreenshotItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedBrandName, setSelectedBrandName] = useState('')
  const [brandCatalog, setBrandCatalog] = useState<CatalogBrand[]>([])
  const [addNewBrand, setAddNewBrand] = useState(false)
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false)
  const verificationAbortControllerRef = useRef<AbortController | null>(null)
  const activeBatchIdRef = useRef<number | null>(null)

  const fetchScreenshots = useCallback(async (signal: AbortSignal) => {
    setError(null)
    setLoading(true)

    try {
      let batchId = activeBatchIdRef.current
      if (batchId === null) {
        const response = await apiClient.post(
          '/products/verify',
          rows.map((row) => ({ provider_id: row.providerId, ssn: row.ssn })),
          { signal },
        )
        batchId = response.data.id as number
        activeBatchIdRef.current = batchId
      }
      const payload = await waitForVerification(batchId, signal)
      activeBatchIdRef.current = null

      if (payload.status === 'failed') {
        setError('products.addProduct.screenshotsVerifyError')
        setItems([])
        return
      }

      const data: VerificationResultEntry[] = Array.isArray(payload.data) ? payload.data : []
      const verifiedItems = mapVerificationResults(data, rows, providers)
      setItems(verifiedItems)
      setSelectedBrandName('')
      setAddNewBrand(false)
    } catch (err: unknown) {
      if (signal.aborted) {
        return
      }

      // Check if error is specific (duplicate SSN, etc)
      const errorResponse = (err as { response?: { data?: { data?: unknown; error?: string } } })?.response?.data
      
      if (errorResponse?.data && Array.isArray(errorResponse.data)) {
        // API returned specific errors for items, show them
        const verifiedItems = mapVerificationResults(errorResponse.data as VerificationResultEntry[], rows, providers)
        setItems(verifiedItems)
        setSelectedBrandName('')
        setAddNewBrand(false)
      } else {
        // Generic error
        setError(errorResponse?.error === 'rate_limited'
          ? 'products.addProduct.screenshotsRateLimited'
          : 'products.addProduct.screenshotsVerifyError')
        setItems([])
      }
    } finally {
      if (verificationAbortControllerRef.current?.signal === signal) {
        setLoading(false)
      }
    }
  }, [rows, providers])

  useEffect(() => {
    if (!active) {
      return
    }

    const controller = new AbortController()
    verificationAbortControllerRef.current?.abort()
    verificationAbortControllerRef.current = controller
    const cancelDeferredRequest = deferVerificationRequest(() => void fetchScreenshots(controller.signal))

    return () => {
      cancelDeferredRequest()
      controller.abort()
      if (verificationAbortControllerRef.current === controller) {
        verificationAbortControllerRef.current = null
      }
    }
  }, [active, rows, fetchScreenshots])

  useEffect(() => {
    if (!active) return
    let cancelled = false
    apiClient.get('/brands').then((response) => {
      if (!cancelled && Array.isArray(response.data)) setBrandCatalog(response.data as CatalogBrand[])
    }).catch(() => {
      if (!cancelled) setBrandCatalog([])
    })
    return () => { cancelled = true }
  }, [active])

  const updateSelectedBrandName = useCallback((name: string) => {
    setSelectedBrandName(name)
    setAddNewBrand(false)
  }, [])

  const toggleAddNewBrand = useCallback((checked: boolean) => setAddNewBrand(checked), [])

  const toggleConfirm = useCallback((rowId: string) => {
    const nextItems = items.map((item) => (item.rowId === rowId ? { ...item, confirmed: !item.confirmed } : item))
    const availableBrands = getConfirmedDetectedBrands(nextItems)
    const nextSelectedBrand = availableBrands.length === 1
      ? availableBrands[0]
      : availableBrands.find((brand) => normalizeBrandName(brand) === normalizeBrandName(selectedBrandName)) ?? ''

    setItems(nextItems)
    if (normalizeBrandName(nextSelectedBrand) !== normalizeBrandName(selectedBrandName)) {
      setAddNewBrand(false)
    }
    setSelectedBrandName(nextSelectedBrand)
  }, [items, selectedBrandName])

  const requestRemove = useCallback(
    (rowId: string) => {
      if (items.length <= 1) {
        setExitConfirmOpen(true)
        return
      }
      const remaining = items.filter((item) => item.rowId !== rowId)
      setItems(remaining)
      const remainingBrands = getConfirmedDetectedBrands(remaining)
      const nextSelectedBrand = remainingBrands.length === 1
        ? remainingBrands[0]
        : remainingBrands.find((brand) => normalizeBrandName(brand) === normalizeBrandName(selectedBrandName)) ?? ''
      if (normalizeBrandName(nextSelectedBrand) !== normalizeBrandName(selectedBrandName)) {
        setAddNewBrand(false)
      }
      setSelectedBrandName(nextSelectedBrand)
    },
    [items, selectedBrandName],
  )

  const dismissExitConfirm = useCallback(() => {
    setExitConfirmOpen(false)
  }, [])

  const isAllConfirmed = items.some((item) => item.confirmed && !item.error)
  const confirmedCount = items.filter((item) => item.confirmed && !item.error).length
  const allFailed = items.length > 0 && items.every((item) => item.error)

  const reset = useCallback(() => {
    verificationAbortControllerRef.current?.abort()
    verificationAbortControllerRef.current = null
    activeBatchIdRef.current = null
    setLoading(false)
    setItems([])
    setError(null)
    setSelectedBrandName('')
    setAddNewBrand(false)
    setExitConfirmOpen(false)
  }, [])

  return {
    items,
    loading,
    error,
    allFailed,
    isAllConfirmed,
    confirmedCount,
    selectedBrandName,
    brandCatalog,
    selectedCatalogBrand: findCatalogBrand(selectedBrandName, brandCatalog),
    productBrandName: getProductBrandName(selectedBrandName, brandCatalog, addNewBrand),
    addNewBrand,
    toggleAddNewBrand,
    detectedBrands: getConfirmedDetectedBrands(items),
    updateSelectedBrandName,
    toggleConfirm,
    requestRemove,
    exitConfirmOpen,
    dismissExitConfirm,
    retry: () => {
      verificationAbortControllerRef.current?.abort()
      const controller = new AbortController()
      verificationAbortControllerRef.current = controller
      void fetchScreenshots(controller.signal)
    },
    reset,
  }
}
