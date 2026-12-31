import { useCallback, useEffect, useRef, useState } from 'react'
import { apiClient } from '../../../shared/api/client'
import { areProviderRowsValid, MAX_PRODUCT_VERIFICATION_ITEMS } from '../utils/productVerification'

export type Provider = {
  id: number
  name: string
}

export type ProviderRow = {
  id: string
  providerId: number | null
  ssn: string
}

let nextProviderRowId = 0

function createEmptyRow(): ProviderRow {
  return { id: `provider-row-${nextProviderRowId++}`, providerId: null, ssn: '' }
}

export function useAddProductProvidersStep({ active }: { active: boolean }) {
  const [providers, setProviders] = useState<Provider[]>([])
  const [providersLoading, setProvidersLoading] = useState(false)
  const [providersError, setProvidersError] = useState<string | null>(null)
  const [rows, setRows] = useState<ProviderRow[]>(() => [createEmptyRow()])
  const hasFetchedRef = useRef(false)

  const loadProviders = useCallback(async () => {
    setProvidersError(null)
    setProvidersLoading(true)

    try {
      const response = await apiClient.get('/providers')
      const payload = response.data
      setProviders(Array.isArray(payload?.data) ? payload.data : [])
    } catch {
      setProvidersError('products.addProduct.providersLoadError')
    } finally {
      setProvidersLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!active || hasFetchedRef.current) {
      return
    }

    hasFetchedRef.current = true
    void loadProviders()
  }, [active, loadProviders])

  const addRow = useCallback(() => {
    setRows((current) => current.length < MAX_PRODUCT_VERIFICATION_ITEMS ? [...current, createEmptyRow()] : current)
  }, [])

  const removeRow = useCallback((id: string) => {
    setRows((current) => (current.length > 1 ? current.filter((row) => row.id !== id) : current))
  }, [])

  const updateRowProvider = useCallback((id: string, providerId: number) => {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, providerId } : row)))
  }, [])

  const updateRowSsn = useCallback((id: string, ssn: string) => {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ssn } : row)))
  }, [])

  const availableProvidersForRow = useCallback((id: string) => {
    void id
    return providers
  }, [providers])

  const isValid = areProviderRowsValid(rows)

  const reset = useCallback(() => {
    setRows([createEmptyRow()])
  }, [])

  return {
    providers,
    providersLoading,
    providersError,
    retryProviders: loadProviders,
    rows,
    addRow,
    removeRow,
    updateRowProvider,
    updateRowSsn,
    availableProvidersForRow,
    isValid,
    maxRows: MAX_PRODUCT_VERIFICATION_ITEMS,
    reset,
  }
}
