import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '../../../shared/api/client'
import {
  errorKeyForCode,
  resolveBatchResults,
  waitForIdentification,
} from './useProductIdentifierLookup'

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('product identifier polling', () => {
  it('keeps successful and failed entries separate in a partially successful batch', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation(async (path) => ({
      data: path.endsWith('/1')
        ? { status: 'completed', identifiers: [{ sku: 'A1', variante: null }] }
        : { status: 'failed', error: 'identification_not_found' },
    }) as never)

    const results = await resolveBatchResults(
      [
        { index: 0, id: 1, status: 'processing' },
        { index: 1, id: 2, status: 'processing' },
      ],
      [
        { key: 0, providerId: 1, url: 'https://www.amazon.es/dp/A' },
        { key: 1, providerId: 2, url: 'https://www.carrefour.es/p/B' },
      ],
      new AbortController().signal,
    )

    expect(results[0].identifiers).toEqual([{ sku: 'A1', variante: null }])
    expect(results[0].error).toBeNull()
    expect(results[1].identifiers).toEqual([])
    expect(results[1].error).toBe('products.identifier.notFound')
  })

  it('maps HTTP failures and polling timeouts to terminal per-entry errors', async () => {
    const getRequest = vi.spyOn(apiClient, 'get').mockRejectedValue({
      isAxiosError: true,
      response: { data: { error: 'identification_not_found' } },
    })
    const httpFailure = await resolveBatchResults(
      [{ index: 0, id: 1, status: 'processing' }],
      [{ key: 0, providerId: 1, url: 'https://www.amazon.es/dp/A' }],
      new AbortController().signal,
    )
    expect(httpFailure[0].error).toBe('products.identifier.notFound')

    getRequest.mockReset().mockRejectedValue(new Error('network error'))
    const networkFailure = await resolveBatchResults(
      [{ index: 0, id: 1, status: 'processing' }],
      [{ key: 0, providerId: 1, url: 'https://www.amazon.es/dp/A' }],
      new AbortController().signal,
    )
    expect(networkFailure[0].error).toBe('products.identifier.failure')

    vi.useFakeTimers()
    getRequest.mockReset()
    getRequest.mockResolvedValue({
      data: { status: 'processing' },
    } as never)
    const timedOut = resolveBatchResults(
      [{ index: 0, id: 2, status: 'processing' }],
      [{ key: 1, providerId: 2, url: 'https://www.carrefour.es/p/B' }],
      new AbortController().signal,
    )
    await vi.runAllTimersAsync()
    const timeoutResult = await timedOut
    expect(getRequest).toHaveBeenCalledTimes(180)
    expect(timeoutResult[0].error).toBe('products.identifier.timeout')
  })

  it('aborts polling and maps missing identification records', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: { status: 'processing' },
    } as never)
    const controller = new AbortController()
    const polling = waitForIdentification(1, controller.signal)
    await Promise.resolve()
    controller.abort()

    await expect(polling).rejects.toMatchObject({ name: 'AbortError' })
    expect(errorKeyForCode('identification_not_found')).toBe('products.identifier.notFound')
  })
})
