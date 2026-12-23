import { LoaderCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '../../../shared/i18n'
import { useAuth } from '../../../app/providers/AuthProvider'
import type { useProductScreenshotsStep } from '../hooks/useProductScreenshotsStep'

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000'

type ScreenshotImageProps = {
  screenshotUrl: string | null
  providerName: string
}

function ScreenshotImage({ screenshotUrl, providerName }: ScreenshotImageProps) {
  const { token } = useAuth()
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [loadingImage, setLoadingImage] = useState(false)
  const objectUrlRef = useRef<string | null>(null)

  useEffect(() => {
    if (!screenshotUrl || !token) {
      setImageUrl(null)
      return
    }

    setLoadingImage(true)
    const loadImage = async () => {
      try {
        const fullUrl = `${API_BASE_URL}${screenshotUrl}`
        const response = await fetch(fullUrl, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        })

        if (!response.ok) {
          throw new Error(`Failed to fetch screenshot: ${response.status}`)
        }

        const blob = await response.blob()
        const url = URL.createObjectURL(blob)
        objectUrlRef.current = url
        setImageUrl(url)
      } catch (err) {
        console.error('Failed to load screenshot:', err)
        setImageUrl(null)
      } finally {
        setLoadingImage(false)
      }
    }

    void loadImage()

    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current)
        objectUrlRef.current = null
      }
    }
  }, [screenshotUrl, token])

  if (loadingImage) {
    return (
      <div className="flex items-center justify-center">
        <LoaderCircle className="h-6 w-6 animate-spin text-cyan-400" />
      </div>
    )
  }

  if (!imageUrl) {
    return null
  }

  return <img src={imageUrl} alt={providerName} className="h-full w-full object-cover" />
}

type ScreenshotsStepProps = {
  screenshotsStep: ReturnType<typeof useProductScreenshotsStep>
}

export function ScreenshotsStep({ screenshotsStep }: ScreenshotsStepProps) {
  const { t } = useTranslation()
  const { items, loading, error, allFailed, confirmedCount, detectedBrands, selectedBrandName, updateSelectedBrandName, toggleConfirm, requestRemove, retry } = screenshotsStep

  if (loading) {
    return (
      <div className="flex flex-col items-center gap-3 py-10">
        <LoaderCircle className="h-8 w-8 animate-spin text-cyan-400" />
        <p className="text-sm text-slate-400">{t('products.addProduct.screenshotsLoading')}</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
        <p>{t(error)}</p>
        <button type="button" onClick={() => void retry()} className="mt-2 text-xs font-medium underline">
          {t('products.addProduct.screenshotsRetry')}
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {allFailed && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4">
          <p className="text-sm text-rose-300">{t('products.addProduct.screenshotsAllFailed')}</p>
          <button type="button" onClick={() => void retry()} className="mt-2 text-xs font-medium text-rose-300 underline">
            {t('products.addProduct.screenshotsRetry')}
          </button>
        </div>
      )}
      {detectedBrands.length > 0 && (
        <div>
          <label htmlFor="detected-brand-choice" className="text-xs font-medium text-slate-400">{t('products.addProduct.brandForProduct')}</label>
          <select id="detected-brand-choice" value={selectedBrandName} onChange={(event) => updateSelectedBrandName(event.target.value)} className="scoopy-field mt-1 w-full px-3 py-2 text-sm">
            {detectedBrands.length > 1 && <option value="">{t('products.addProduct.chooseBrand')}</option>}
            {detectedBrands.map((brand) => <option key={brand} value={brand}>{brand}</option>)}
          </select>
        </div>
      )}
        <p className="text-sm text-slate-400">{t('products.addProduct.matchesSelected', { count: confirmedCount })}</p>
        {items.map((item) => (
          <div key={item.rowId} className="scoopy-inset flex items-start gap-4 p-4">
            <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-slate-950/70">
              {item.screenshotUrl ? <ScreenshotImage screenshotUrl={item.screenshotUrl} providerName={item.providerName} /> : <span className="px-2 text-center text-[10px] text-slate-500">{t('products.addProduct.screenshotItemError')}</span>}
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-200">{item.providerName} <span className="px-1 text-slate-500">·</span><span className="break-all font-normal text-slate-400">{item.ssn}</span></p>
              {item.productName && <p className="mt-2 text-sm font-semibold text-slate-100">{item.productName}</p>}
              {item.brandName && <p className="mt-1 text-xs text-slate-400">{t('products.addProduct.detectedBrand')}: <span className="text-slate-200">{item.brandName}</span></p>}
              {item.error ? (
                <div className="mt-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2">
                  {item.error === 'duplicate_ssn' ? (
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-rose-300">{t('products.addProduct.productAlreadyExists', { provider: item.providerName })}</p>
                      {item.productName && <p className="text-xs text-rose-200">{item.productName}</p>}
                    </div>
                  ) : (
                    <p className="text-xs text-rose-300">
                      {item.error.toLowerCase().replaceAll('_', ' ') === 'verification failed'
                        ? t('products.addProduct.productNotFound')
                        : item.error}
                    </p>
                  )}
                </div>
              ) : (
                <label className="mt-3 flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={item.confirmed}
                    onChange={() => toggleConfirm(item.rowId)}
                    className="h-4 w-4 rounded border-white/20 bg-slate-950/70 accent-cyan-500"
                  />
                  {t('products.addProduct.confirmMatch')}
                </label>
              )}
            </div>

            <button
              type="button"
              onClick={() => requestRemove(item.rowId)}
              aria-label={t('products.addProduct.removeProvider')}
              className="shrink-0 rounded-xl border border-white/10 px-2 py-2 text-sm text-slate-400 transition hover:bg-white/5"
            >
              ×
            </button>
          </div>
        ))}
    </div>
  )
}
