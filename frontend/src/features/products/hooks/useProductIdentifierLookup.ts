import { isAxiosError } from 'axios'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { apiClient } from '../../../shared/api/client'
import type { Provider } from './useAddProductProvidersStep'

type IdentificationStatus = 'pending' | 'processing' | 'completed' | 'failed'

type ProductVariant = {
  variante: string | null
  sku: string
}

type LookupEntry = {
  key: number
  providerId: number | null
  url: string
}

type LookupResult = LookupEntry & {
  identifiers: ProductVariant[]
  error: string | null
  providerUrl: string | null
}

type IdentificationResponse = {
  id?: number
  status?: IdentificationStatus
  identifiers?: ProductVariant[] | null
  error?: string | null
  provider_url?: string
}

type AcceptedBatchItem = {
  index: number
  id?: number | null
  status: IdentificationStatus
  error?: string | null
  provider_url?: string
}

type BatchSubmissionResponse = {
  batch_id: string
  items: AcceptedBatchItem[]
}

function isProductVariant(value: unknown): value is ProductVariant {
  return typeof value === 'object' &&
    value !== null &&
    'sku' in value &&
    typeof value.sku === 'string' &&
    value.sku.trim() !== '' &&
    'variante' in value &&
    (value.variante === null || typeof value.variante === 'string')
}

function isProductVariants(value: unknown): value is ProductVariant[] {
  return Array.isArray(value) && value.length > 0 && value.every(isProductVariant)
}

function isProvider(value: unknown): value is Provider {
  if (typeof value !== 'object' || value === null || !('id' in value) || !('name' in value)) {
    return false
  }

  return typeof value.id === 'number' && typeof value.name === 'string'
}

function isAcceptedBatchItem(value: unknown): value is AcceptedBatchItem {
  if (typeof value !== 'object' || value === null || !('index' in value) || !('status' in value)) {
    return false
  }

  return typeof value.index === 'number' &&
    Number.isSafeInteger(value.index) &&
    (value.status === 'pending' || value.status === 'processing' || value.status === 'completed' || value.status === 'failed') &&
    (!('id' in value) || value.id === null || Number.isSafeInteger(value.id)) &&
    (!('error' in value) || value.error === null || typeof value.error === 'string') &&
    (!('provider_url' in value) || typeof value.provider_url === 'string')
}

const POLL_INTERVAL_MS = 1000
const MAX_POLLS = 180
const MAX_BATCH_ITEMS = 7
const SUPPORTED_PROVIDER_IDS = new Set([1, 2, 3, 4, 5])

function wait(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Identification polling was cancelled', 'AbortError'))
      return
    }

    const cleanup = () => signal.removeEventListener('abort', abort)
    const timeoutId = globalThis.setTimeout(() => {
      signal.removeEventListener('abort', abort)
      resolve()
    }, milliseconds)
    const abort = () => {
      globalThis.clearTimeout(timeoutId)
      cleanup()
      reject(new DOMException('Identification polling was cancelled', 'AbortError'))
    }

    signal.addEventListener('abort', abort, { once: true })
  })
}

export async function waitForIdentification(id: number, signal: AbortSignal) {
  for (let attempt = 0; attempt < MAX_POLLS; attempt += 1) {
    const response = await apiClient.get<IdentificationResponse>(`/product_identifications/${id}`, { signal })
    const payload = response.data

    if (payload.status === 'completed' || payload.status === 'failed') {
      return payload
    }

    if (payload.status !== 'pending' && payload.status !== 'processing') {
      throw new Error('Invalid identification response')
    }

    await wait(POLL_INTERVAL_MS, signal)
  }

  throw new Error('Identification polling timed out')
}

export function errorKeyForCode(code: string | null | undefined) {
  switch (code) {
    case 'invalid_provider':
      return 'products.identifier.invalidProvider'
    case 'invalid_url':
      return 'products.identifier.invalidUrl'
    case 'provider_url_mismatch':
      return 'products.identifier.providerUrlMismatch'
    case 'rate_limited':
      return 'products.identifier.rateLimited'
    case 'identifier_not_found':
    case 'identification_not_found':
      return 'products.identifier.notFound'
    case 'identification_timeout':
      return 'products.identifier.timeout'
    case 'identification_unavailable':
      return 'products.identifier.unavailable'
    case 'batch_limit_exceeded':
      return 'products.identifier.batchLimitExceeded'
    case 'invalid_batch':
      return 'products.identifier.invalidBatch'
    default:
      return 'products.identifier.failure'
  }
}

export async function resolveBatchResults(
  acceptedItems: AcceptedBatchItem[],
  submittedEntries: LookupEntry[],
  signal: AbortSignal,
): Promise<LookupResult[]> {
  return Promise.all(acceptedItems.map(async (accepted, index) => {
    const entry = submittedEntries[index]
    const failureResult = (code: string | null | undefined, providerUrl?: string): LookupResult => ({
      ...entry,
      identifiers: [],
      error: errorKeyForCode(code),
      providerUrl: providerUrl ?? null,
    })

    if (accepted.status === 'failed') {
      return failureResult(accepted.error, accepted.provider_url)
    }
    if (!Number.isSafeInteger(accepted.id) || !accepted.id) {
      throw new Error('Invalid batch identification response')
    }

    try {
      const result = await waitForIdentification(accepted.id, signal)
      if (result.status === 'failed') {
        return failureResult(result.error, result.provider_url)
      }
      if (!isProductVariants(result.identifiers)) {
        throw new Error('Invalid identification response')
      }

      return {
        ...entry,
        identifiers: result.identifiers,
        error: null,
        providerUrl: null,
      }
    } catch (requestError: unknown) {
      if (signal.aborted) throw requestError
      const code = isAxiosError<{ error?: string }>(requestError)
        ? requestError.response?.data?.error
        : requestError instanceof Error && requestError.message === 'Identification polling timed out'
          ? 'identification_timeout'
          : undefined
      return failureResult(code)
    }
  }))
}

function errorKey(error: unknown) {
  if (error instanceof Error && error.message === 'Identification polling timed out') {
    return 'products.identifier.timeout'
  }

  const code = isAxiosError<{ error?: string }>(error) ? error.response?.data?.error : undefined
  return errorKeyForCode(code)
}

function isValidProductUrl(url: string) {
  try {
    const parsed = new URL(url.trim())
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password
  } catch {
    return false
  }
}

export function useProductIdentifierLookup() {
  const [providers, setProviders] = useState<Provider[]>([])
  const [entries, setEntries] = useState<LookupEntry[]>([
    { key: 0, providerId: null, url: '' },
  ])
  const [providersLoading, setProvidersLoading] = useState(true)
  const [providersError, setProvidersError] = useState<string | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [results, setResults] = useState<LookupResult[]>([])
  const [error, setError] = useState<string | null>(null)
  const [copyState, setCopyState] = useState<{ key: number; sku: string; status: 'copied' | 'failed' } | null>(null)
  const requestControllerRef = useRef<AbortController | null>(null)
  const nextEntryKeyRef = useRef(1)

  const requestProviders = useCallback(async (signal?: AbortSignal) => {
    const response = await apiClient.get('/providers', { signal })
    const data: unknown = response.data?.data
    if (!Array.isArray(data)) {
      throw new Error('Invalid providers response')
    }

    return data.filter(isProvider).filter((provider) => SUPPORTED_PROVIDER_IDS.has(provider.id))
  }, [])

  useEffect(() => {
    let active = true
    const controller = new AbortController()

    requestProviders(controller.signal)
      .then((supportedProviders) => {
        if (!active) return
        setProviders(supportedProviders)
        const defaultProviderId = supportedProviders[0]?.id ?? null
        setEntries((current) => current.map((entry) => ({
          ...entry,
          providerId: entry.providerId ?? defaultProviderId,
        })))
        if (supportedProviders.length === 0) {
          setProvidersError('products.identifier.noProviders')
        }
      })
      .catch(() => {
        if (active && !controller.signal.aborted) setProvidersError('products.identifier.providersError')
      })
      .finally(() => {
        if (active) setProvidersLoading(false)
      })

    return () => {
      active = false
      controller.abort()
      requestControllerRef.current?.abort()
    }
  }, [requestProviders])

  const resetResults = useCallback(() => {
    setStatus('idle')
    setResults([])
    setError(null)
    setCopyState(null)
  }, [])

  const loadProviders = useCallback(async () => {
    setProvidersError(null)
    setProvidersLoading(true)

    try {
      const supportedProviders = await requestProviders()
      setProviders(supportedProviders)
      const defaultProviderId = supportedProviders[0]?.id ?? null
      setEntries((current) => current.map((entry) => ({
        ...entry,
        providerId: entry.providerId ?? defaultProviderId,
      })))
      if (supportedProviders.length === 0) setProvidersError('products.identifier.noProviders')
    } catch {
      setProvidersError('products.identifier.providersError')
    } finally {
      setProvidersLoading(false)
    }
  }, [requestProviders])

  const updateProviderId = useCallback((key: number, value: number) => {
    setEntries((current) => current.map((entry) => (
      entry.key === key ? { ...entry, providerId: value } : entry
    )))
    resetResults()
  }, [resetResults])

  const updateUrl = useCallback((key: number, value: string) => {
    setEntries((current) => current.map((entry) => (
      entry.key === key ? { ...entry, url: value } : entry
    )))
    resetResults()
  }, [resetResults])

  const addEntry = useCallback(() => {
    setEntries((current) => {
      if (current.length >= MAX_BATCH_ITEMS) return current
      return [...current, {
        key: nextEntryKeyRef.current++,
        providerId: providers[0]?.id ?? null,
        url: '',
      }]
    })
    resetResults()
  }, [providers, resetResults])

  const removeEntry = useCallback((key: number) => {
    setEntries((current) => current.length <= 1
      ? current
      : current.filter((entry) => entry.key !== key))
    resetResults()
  }, [resetResults])

  const submit = useCallback(async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (
      entries.length === 0 ||
      entries.length > MAX_BATCH_ITEMS ||
      entries.some((entry) => entry.providerId === null || !isValidProductUrl(entry.url))
    ) {
      return
    }

    requestControllerRef.current?.abort()
    const controller = new AbortController()
    requestControllerRef.current = controller
    const submittedEntries = entries
    setStatus('loading')
    setResults([])
    setError(null)
    setCopyState(null)

    try {
      const response = await apiClient.post<BatchSubmissionResponse>(
        '/product_identifications',
        {
          items: submittedEntries.map((entry) => ({
            provider_id: entry.providerId,
            url: entry.url.trim(),
          })),
        },
        { signal: controller.signal },
      )
      const acceptedItems: unknown = response.data?.items
      if (
        typeof response.data?.batch_id !== 'string' ||
        !Array.isArray(acceptedItems) ||
        acceptedItems.length !== submittedEntries.length ||
        !acceptedItems.every(isAcceptedBatchItem)
      ) {
        throw new Error('Invalid batch identification response')
      }

      const orderedItems = [...acceptedItems].sort((a, b) => a.index - b.index)
      if (orderedItems.some((item, index) => item.index !== index)) {
        throw new Error('Invalid batch identification response')
      }

      const batchResults = await resolveBatchResults(
        orderedItems,
        submittedEntries,
        controller.signal,
      )

      setResults(batchResults)
      setStatus(batchResults.some((result) => result.identifiers.length > 0) ? 'success' : 'error')
    } catch (requestError: unknown) {
      if (controller.signal.aborted) return
      setError(errorKey(requestError))
      setStatus('error')
    } finally {
      if (requestControllerRef.current === controller) {
        requestControllerRef.current = null
      }
    }
  }, [entries])

  const copyIdentifier = useCallback(async (key: number, sku: string) => {
    try {
      await navigator.clipboard.writeText(sku)
      setCopyState({ key, sku, status: 'copied' })
    } catch {
      setCopyState({ key, sku, status: 'failed' })
    }
  }, [])

  const searchAnother = useCallback(() => {
    const firstProviderId = providers[0]?.id ?? null
    setEntries([{
      key: nextEntryKeyRef.current++,
      providerId: firstProviderId,
      url: '',
    }])
    setResults([])
    setError(null)
    setCopyState(null)
    setStatus('idle')
  }, [providers])

  const entriesValid = entries.length > 0 &&
    entries.length <= MAX_BATCH_ITEMS &&
    entries.every((entry) => entry.providerId !== null && isValidProductUrl(entry.url))

  return {
    providers,
    entries,
    results,
    providersLoading,
    providersError,
    status,
    error,
    copyState,
    entriesValid,
    maxBatchItems: MAX_BATCH_ITEMS,
    loadProviders,
    updateProviderId,
    updateUrl,
    addEntry,
    removeEntry,
    submit,
    copyIdentifier,
    searchAnother,
  }
}
