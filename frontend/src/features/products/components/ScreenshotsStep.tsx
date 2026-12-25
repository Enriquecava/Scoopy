import * as Dialog from '@radix-ui/react-dialog'
import { AlertCircle, CheckCircle2, LoaderCircle, Maximize2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '../../../shared/i18n'
import { useAuth } from '../../../app/providers/AuthProvider'
import type { useProductScreenshotsStep } from '../hooks/useProductScreenshotsStep'
import { findCatalogBrand } from '../utils/productVerification'

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000'

type ScreenshotImageProps = { screenshotUrl: string; providerName: string; onExpand?: () => void }

function ScreenshotImage({ screenshotUrl, providerName, onExpand }: ScreenshotImageProps) {
  const { token } = useAuth()
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [imageFailed, setImageFailed] = useState(false)
  const objectUrlRef = useRef<string | null>(null)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    fetch(`${API_BASE_URL}${screenshotUrl}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Failed to fetch screenshot: ${response.status}`)
        return response.blob()
      })
      .then((blob) => {
        if (cancelled) return
        const url = URL.createObjectURL(blob)
        objectUrlRef.current = url
        setImageUrl(url)
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          console.error('Failed to load screenshot:', err)
          setImageFailed(true)
        }
      })

    return () => {
      cancelled = true
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
      objectUrlRef.current = null
    }
  }, [screenshotUrl, token])

  if (!imageUrl && !imageFailed && token) return <div className="flex h-full items-center justify-center"><LoaderCircle className="h-6 w-6 animate-spin text-cyan-400" /></div>
  if (!imageUrl) return <div className="flex h-full items-center justify-center px-2 text-center text-xs text-slate-500">{providerName}</div>

  return (
    <button type="button" onClick={onExpand} className="group relative block h-full w-full cursor-zoom-in" aria-label={`${providerName} screenshot`}>
      <img src={imageUrl} alt={`${providerName} product screenshot`} className="h-full w-full object-contain" />
      <span className="absolute inset-x-1 bottom-1 flex items-center justify-center gap-1 rounded bg-slate-950/85 px-1 py-1 text-[10px] font-medium text-cyan-300 opacity-0 transition group-hover:opacity-100"><Maximize2 className="h-3 w-3" /></span>
    </button>
  )
}

function ProviderBadge({ name }: { name: string }) {
  const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '')
  const logoFiles: Record<string, string> = {
    amazon: 'amazon.svg',
    carrefour: 'carrefour.svg',
    primor: 'primor.svg',
    druni: 'druni.svg',
    elcorteingles: 'el-corte-ingles.svg',
  }
  const logoFile = logoFiles[slug]
  const logoClass = slug === 'primor' ? 'h-4 w-auto max-w-12 object-contain' : 'h-5 w-7 object-contain'
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-slate-950/40 px-2 py-1 text-xs font-semibold text-slate-100">
      {logoFile ? <img src={`/providers/${logoFile}`} alt="" className={logoClass} /> : <span aria-hidden="true" className="flex h-5 w-5 items-center justify-center rounded-full bg-cyan-500/20 text-[10px] text-cyan-200">{name.slice(0, 1).toUpperCase()}</span>}
      {name || 'Proveedor'}
    </span>
  )
}

type ScreenshotsStepProps = { screenshotsStep: ReturnType<typeof useProductScreenshotsStep> }

export function ScreenshotsStep({ screenshotsStep }: ScreenshotsStepProps) {
  const { t } = useTranslation()
  const {
    items, loading, error, allFailed, confirmedCount, detectedBrands, selectedBrandName,
    updateSelectedBrandName, toggleConfirm, requestRemove, retry, brandCatalog,
    selectedCatalogBrand, addNewBrand, toggleAddNewBrand,
  } = screenshotsStep
  const [expandedScreenshot, setExpandedScreenshot] = useState<{ url: string; provider: string } | null>(null)

  if (loading) return <div className="flex flex-col items-center gap-3 py-10"><LoaderCircle className="h-8 w-8 animate-spin text-cyan-400" /><p className="text-sm text-slate-400">{t('products.addProduct.screenshotsLoading')}</p></div>
  if (error) return <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300"><p>{t(error)}</p><button type="button" onClick={() => void retry()} className="mt-2 text-xs font-medium underline">{t('products.addProduct.screenshotsRetry')}</button></div>

  return (
    <div className="space-y-4">
      {allFailed && <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4"><p className="text-sm text-rose-300">{t('products.addProduct.screenshotsAllFailed')}</p><button type="button" onClick={() => void retry()} className="mt-2 text-xs font-medium text-rose-300 underline">{t('products.addProduct.screenshotsRetry')}</button></div>}
      <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/5 px-3 py-2 text-sm text-cyan-100">{t('products.addProduct.matchesSelected', { count: confirmedCount })}</div>

      {items.map((item) => {
        const matchedBrand = item.brandName ? findCatalogBrand(item.brandName, brandCatalog) : undefined
        return (
          <article key={item.rowId} className={`scoopy-inset overflow-hidden p-3 sm:p-4 ${item.error ? 'border-rose-500/40 bg-rose-500/5' : ''}`}>
            <header className="mb-3 flex flex-wrap items-center gap-2">
              <ProviderBadge name={item.providerName} />
              <span className="text-slate-600">·</span>
              <span className="break-all text-xs text-slate-400">{item.ssn}</span>
              <span className={`ml-auto inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-semibold ${item.error ? 'border-rose-400/40 bg-rose-500/10 text-rose-300' : 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300'}`}>
                {item.error ? <><AlertCircle className="h-3.5 w-3.5" />{t('products.addProduct.productNotFound')}</> : <><CheckCircle2 className="h-3.5 w-3.5" />{t('products.addProduct.verified')}</>}
              </span>
              <button type="button" onClick={() => requestRemove(item.rowId)} aria-label={t('products.addProduct.removeProvider')} className="rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
            </header>

            <div className="flex items-start gap-3 sm:gap-4">
              {item.screenshotUrl && !item.error && (
                <div className="w-24 shrink-0 sm:w-28">
                  <div className="h-28 overflow-hidden rounded-lg border border-white/10 bg-slate-950/70 sm:h-32">
                    <ScreenshotImage key={`${item.rowId}-${item.screenshotUrl}`} screenshotUrl={item.screenshotUrl} providerName={item.providerName} onExpand={() => setExpandedScreenshot({ url: item.screenshotUrl!, provider: item.providerName })} />
                  </div>
                  <button type="button" onClick={() => setExpandedScreenshot({ url: item.screenshotUrl!, provider: item.providerName })} className="mt-1 flex w-full items-center justify-center gap-1 text-[11px] font-medium text-cyan-300 hover:text-cyan-200"><Maximize2 className="h-3 w-3" />{t('products.addProduct.expandScreenshot')}</button>
                </div>
              )}

              <div className="min-w-0 flex-1">
                {item.error ? (
                  <div className="flex min-h-20 items-center gap-3 text-rose-300"><AlertCircle className="h-6 w-6 shrink-0" /><p className="text-sm font-semibold">{item.error === 'duplicate_ssn' ? t('products.addProduct.productAlreadyExists', { provider: item.providerName }) : t('products.addProduct.productNotFound')}</p></div>
                ) : <>
                  {item.productName && <p className="text-sm font-semibold text-slate-100">{item.productName}</p>}
                  {item.brandName && <p className="mt-1 text-xs text-slate-400">{t('products.addProduct.detectedBrand')}: <span className="font-medium text-slate-200">{item.brandName}</span></p>}
                  {item.brandName && <p className={`mt-1 flex items-center gap-1 text-xs font-medium ${matchedBrand ? 'text-emerald-300' : 'text-amber-300'}`}>
                    {matchedBrand ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />}
                    {matchedBrand ? t('products.addProduct.brandCatalogMatch', { brand: matchedBrand.name }) : t('products.addProduct.brandNotInCatalog')}
                  </p>}
                  <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                    <input type="checkbox" checked={item.confirmed} onChange={() => toggleConfirm(item.rowId)} className="h-4 w-4 rounded border-white/20 bg-slate-950/70 accent-cyan-500" />
                    {t('products.addProduct.confirmMatch')}
                  </label>
                </>}
              </div>
            </div>
          </article>
        )
      })}

      {detectedBrands.length > 0 && <section className="space-y-2 rounded-xl border border-white/10 bg-slate-950/25 p-3">
        {detectedBrands.length > 1 && <div><label htmlFor="detected-brand-choice" className="text-xs font-medium text-slate-300">{t('products.addProduct.brandForProduct')}</label><select id="detected-brand-choice" value={selectedBrandName} onChange={(event) => updateSelectedBrandName(event.target.value)} className="scoopy-field mt-1 w-full px-3 py-2 text-sm"><option value="">{t('products.addProduct.chooseBrand')}</option>{detectedBrands.map((brand) => <option key={brand} value={brand}>{brand}</option>)}</select></div>}
        {selectedBrandName && selectedCatalogBrand ? <div className="flex items-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-sm font-medium text-emerald-200"><CheckCircle2 className="h-4 w-4 shrink-0" />{t('products.addProduct.productBrandExisting', { brand: selectedCatalogBrand.name })}</div> : selectedBrandName ? <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-500/5 px-3 py-2 text-sm text-amber-100"><input type="checkbox" checked={addNewBrand} onChange={(event) => toggleAddNewBrand(event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-cyan-500" /><span><span className="font-medium">{t('products.addProduct.addBrandToCatalog', { brand: selectedBrandName })}</span><span className="mt-0.5 block text-xs text-slate-400">{t('products.addProduct.addBrandHint')}</span></span></label> : null}
      </section>}

      <Dialog.Root open={Boolean(expandedScreenshot)} onOpenChange={(open) => { if (!open) setExpandedScreenshot(null) }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[60] bg-slate-950/85" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-[60] max-h-[90vh] w-[min(92vw,900px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/15 bg-slate-950 p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between"><Dialog.Title className="text-sm font-semibold text-slate-100">{expandedScreenshot?.provider}</Dialog.Title><Dialog.Close className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white" aria-label={t('products.addProduct.closeScreenshot')}><X className="h-5 w-5" /></Dialog.Close></div>
            {expandedScreenshot && <div className="flex h-[78vh] justify-center"><ScreenshotImage key={expandedScreenshot.url} screenshotUrl={expandedScreenshot.url} providerName={expandedScreenshot.provider} /></div>}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  )
}
