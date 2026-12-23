import { useCallback, useEffect, useRef, useState } from 'react'
import { apiClient } from '../../../shared/api/client'
import type { Provider, ProviderRow } from './useAddProductProvidersStep'
import { mapVerificationResults, type VerificationResultEntry } from '../utils/productVerification'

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
    let timeoutId: number | undefined
    const cleanup = () => {
      signal.removeEventListener('abort', abort)
    }
    const resolveTimeout = () => {
      cleanup()
      resolve()
    }
    const abort = () => {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId)
      }
      cleanup()
      reject(new DOMException('Verification polling was cancelled', 'AbortError'))
    }

    if (signal.aborted) {
      abort()
      return
    }

    signal.addEventListener('abort', abort, { once: true })
    timeoutId = window.setTimeout(resolveTimeout, milliseconds)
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
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false)
  const verificationAbortControllerRef = useRef<AbortController | null>(null)

  const fetchScreenshots = useCallback(async (signal: AbortSignal) => {
    setError(null)
    setLoading(true)

    try {
      const response = await apiClient.post(
        '/products/verify',
        rows.map((row) => ({ provider_id: row.providerId, ssn: row.ssn })),
        { signal },
      )
      const payload = await waitForVerification(response.data.id as number, signal)

      if (payload.status === 'failed') {
        setError('products.addProduct.screenshotsVerifyError')
        setItems([])
        return
      }

      const data: VerificationResultEntry[] = Array.isArray(payload.data) ? payload.data : []
      const verifiedItems = mapVerificationResults(data, rows, providers)
      setItems(verifiedItems)
      const detectedBrands = [...new Set(verifiedItems.filter((item) => !item.error).map((item) => item.brandName).filter((brand): brand is string => Boolean(brand)))]
      setSelectedBrandName(detectedBrands.length === 1 ? detectedBrands[0] : '')
    } catch (err: unknown) {
      if (signal.aborted) {
        return
      }

      // Check if error is specific (duplicate SSN, etc)
      const errorResponse = (err as any)?.response?.data
      
      if (errorResponse?.data && Array.isArray(errorResponse.data)) {
        // API returned specific errors for items, show them
        const verifiedItems = mapVerificationResults(errorResponse.data as VerificationResultEntry[], rows, providers)
        setItems(verifiedItems)
        const detectedBrands = [...new Set(verifiedItems.filter((item) => !item.error).map((item) => item.brandName).filter((brand): brand is string => Boolean(brand)))]
        setSelectedBrandName(detectedBrands.length === 1 ? detectedBrands[0] : '')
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
    void fetchScreenshots(controller.signal)

    return () => {
      controller.abort()
      if (verificationAbortControllerRef.current === controller) {
        verificationAbortControllerRef.current = null
      }
    }
  }, [active, rows, fetchScreenshots])

  const toggleConfirm = useCallback((rowId: string) => {
    setItems((current) => current.map((item) => (item.rowId === rowId ? { ...item, confirmed: !item.confirmed } : item)))
  }, [])

  const requestRemove = useCallback(
    (rowId: string) => {
      if (items.length <= 1) {
        setExitConfirmOpen(true)
        return
      }
      const remaining = items.filter((item) => item.rowId !== rowId)
      setItems(remaining)
      const remainingBrands = [...new Set(remaining.filter((item) => !item.error).map((item) => item.brandName).filter((brand): brand is string => Boolean(brand)))]
      if (!remainingBrands.includes(selectedBrandName)) {
        setSelectedBrandName(remainingBrands.length === 1 ? remainingBrands[0] : '')
      }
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
    setLoading(false)
    setItems([])
    setError(null)
    setSelectedBrandName('')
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
    detectedBrands: [...new Set(items.filter((item) => !item.error).map((item) => item.brandName).filter((brand): brand is string => Boolean(brand)))],
    updateSelectedBrandName: setSelectedBrandName,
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
