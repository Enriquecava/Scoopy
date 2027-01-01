import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Pencil, Plus, Save, Trash2, TrendingUp, X } from 'lucide-react'
import { apiClient } from '../../../shared/api/client'
import { useAuth } from '../../../app/providers/AuthProvider'
import { useTranslation } from '../../../shared/i18n'
import { ProductEnrichment } from '../components/ProductEnrichment'
import { ProviderOfferCard } from '../components/ProviderOfferCard'
import {
  latestPricesByListingPresentation,
  listingPresentationPriceKey,
  normalizePackagePrice,
  priceForHistoryDisplay,
  priceHistoryForPresentation,
} from '../utils/priceNormalization'
import { downsamplePriceHistory, minimumPricePerWindow } from '../utils/downsamplePriceHistory'
import { persistListingPresentation, persistProductPresentation, productDetailUpdatePayload } from '../utils/productDetailEditing'
import { bestPriceOfferIds as calculateBestPriceOfferIds, presentationsWithOffers } from '../utils/offerCardLogic'

type ProviderProduct = {
  id: number
  provider_id: string | number
  ssn: string | null
  provider_name: string | null
  product_presentation_id: number
}

type ProductDetail = {
  id: string | number
  name: string
  image_url?: string | null
  providers_products?: ProviderProduct[]
  brand: { id: number; name: string } | null
  category: { id: number; name: string } | null
  presentations: ProductPresentation[]
}

type CatalogOption = { id: number; name: string }

function ProductImage({ src, alt, className }: { src?: string | null; alt: string; className: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const imageSrc = src && failedSrc !== src ? src : '/products/product-placeholder.svg'

  return (
    <img
      src={imageSrc}
      alt={alt}
      className={className}
      onError={() => setFailedSrc(src ?? '')}
    />
  )
}

export function InlinePresentationEditor({
  productId,
  presentation,
  onCancel,
  onSaved,
}: {
  productId: string | number
  presentation: ProductPresentation | null
  onCancel: () => void
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const [measures, setMeasures] = useState<CatalogOption[]>([])
  const [value, setValue] = useState(presentation?.unit?.value ?? '')
  const [measureId, setMeasureId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    let cancelled = false
    apiClient.get('/unit_measures')
      .then(({ data }) => {
        const options = Array.isArray(data) ? data as CatalogOption[] : []
        if (cancelled) return
        setMeasures(options)
        setMeasureId(String(options.find((item) => item.name === presentation?.unit_measure?.name)?.id ?? ''))
      })
      .catch(() => {
        if (!cancelled) setError(true)
      })
    return () => {
      cancelled = true
    }
  }, [presentation?.unit_measure?.name])

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError(false)
    try {
      await persistProductPresentation(productId, presentation?.id ?? null, value, measureId)
      onSaved()
    } catch {
      setError(true)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} className="mt-3 grid gap-2 rounded-xl border border-cyan-400/30 bg-slate-950/50 p-3 sm:grid-cols-[1fr_1.2fr_auto_auto] sm:items-end">
      <p className="text-sm font-semibold text-slate-100 sm:col-span-4">{t(presentation ? 'products.enrichment.editPresentation' : 'products.enrichment.addPresentation')}</p>
      <label className="text-xs text-slate-400">
        {t('products.enrichment.quantity')}
        <input type="number" min="0.0001" step="0.0001" value={value} onChange={(event) => setValue(event.target.value)} className="scoopy-field mt-1 w-full px-3 py-2 text-sm" />
      </label>
      <label className="text-xs text-slate-400">
        {t('products.enrichment.measure')}
        <select value={measureId} onChange={(event) => setMeasureId(event.target.value)} className="scoopy-field mt-1 w-full px-3 py-2 text-sm">
          <option value="">—</option>
          {measures.map((measure) => <option key={measure.id} value={measure.id}>{measure.name}</option>)}
        </select>
      </label>
      {error ? <p role="alert" className="text-xs text-rose-300 sm:col-span-2">{t('products.enrichment.saveError')}</p> : null}
      <button type="submit" disabled={busy} className="scoopy-primary-button px-3 py-2 text-xs">{t('products.enrichment.save')}</button>
      <button type="button" disabled={busy} onClick={onCancel} className="scoopy-secondary-button px-3 py-2 text-xs">{t('admin.cancel')}</button>
    </form>
  )
}

export function ProductAdminActions({
  role,
  isEditing,
  isSaving,
  onEdit,
  onSave,
  onCancel,
  onDelete,
}: {
  role: 'user' | 'admin' | null
  isEditing: boolean
  isSaving: boolean
  onEdit: () => void
  onSave: () => void
  onCancel: () => void
  onDelete: () => void
}) {
  const { t } = useTranslation()
  if (role !== 'admin') return null

  return (
    <div className="flex shrink-0 flex-wrap gap-2 sm:pl-3">
      {isEditing ? (
        <>
          <button type="button" onClick={onCancel} aria-label={t('admin.cancel')} title={t('admin.cancel')} className="inline-flex items-center justify-center rounded-xl border border-white/10 px-3 py-2 text-slate-200 hover:bg-white/5"><X className="h-5 w-5" /></button>
          <button type="button" onClick={onSave} disabled={isSaving} className="scoopy-primary-button px-4 py-2 text-sm"><Save className="h-4 w-4" />{isSaving ? t('admin.savingProduct') : t('admin.saveProduct')}</button>
        </>
      ) : (
        <>
          <button type="button" onClick={onEdit} aria-label={t('admin.editProduct')} title={t('admin.editProduct')} className="inline-flex items-center justify-center rounded-xl border border-white/15 px-3 py-2 text-slate-100 hover:border-cyan-400/50 hover:text-cyan-200"><Pencil className="h-5 w-5" /></button>
          <button type="button" onClick={onDelete} aria-label={t('admin.deleteProduct')} title={t('admin.deleteProduct')} className="inline-flex items-center justify-center rounded-xl border border-rose-500/30 px-3 py-2 text-rose-300 hover:bg-rose-500/10"><Trash2 className="h-5 w-5" /></button>
        </>
      )}
    </div>
  )
}

export function PresentationAdminControls({
  role,
  providerName,
  currentPresentation,
  presentations,
  editing,
  onReassign,
  onEdit,
}: {
  role: 'user' | 'admin' | null
  providerName: string
  currentPresentation: ProductPresentation | undefined
  presentations: ProductPresentation[]
  editing: boolean
  onReassign: (presentationId: string) => void
  onEdit: () => void
}) {
  const { t } = useTranslation()
  if (role !== 'admin') {
    return <p className="mt-1 font-medium text-slate-200">{currentPresentation ? presentationLabel(currentPresentation, t('products.enrichment.unknown')) : t('products.enrichment.unknown')}</p>
  }

  return (
    <div className="mt-1 flex items-center gap-2">
      <select
        aria-label={`${providerName} ${t('products.detail.presentation')}`}
        value={currentPresentation?.id ?? ''}
        onChange={(event) => onReassign(event.target.value)}
        className="scoopy-field min-w-0 max-w-56 px-3 py-2 text-sm"
      >
        {presentations.map((item) => <option key={item.id} value={item.id}>{presentationLabel(item, t('products.enrichment.unknown'))}</option>)}
      </select>
      {currentPresentation ? (
        <button
          type="button"
          aria-label={`${t('products.enrichment.editPresentation')}: ${presentationLabel(currentPresentation, t('products.enrichment.unknown'))}`}
          title={t('products.enrichment.editPresentation')}
          onClick={onEdit}
          className={`inline-flex shrink-0 items-center justify-center rounded-lg border p-2 transition ${editing ? 'border-cyan-400 text-cyan-300' : 'border-white/15 text-slate-200 hover:border-cyan-400/50 hover:text-cyan-200'}`}
        >
          <Pencil className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  )
}

type ProductPresentation = {
  id: number
  unit: { value: string } | null
  unit_measure: {
    name: string
    normalization_dimension: 'mass' | 'volume' | 'count' | null
    normalization_factor: number | string | null
    normalized_unit: string | null
  } | null
}

type PriceHistoryItem = {
  price: number | string
  currency: string | null
  created_at: string
  provider_name: string | null
  providers_product_id: number | null
  product_presentation_id: number
}

type PriceHistoryPayload = {
  id: string | number
  name: string
  price_history: PriceHistoryItem[]
  latest_prices: PriceHistoryItem[]
}

type ScraperIncident = {
  provider_id: string | number
  provider_name: string | null
  providers_product_id: number | null
  product_presentation_id: number
  created_at: string
}

type ChartPoint = {
  x: number
  y: number
  timestamp: number
  value: number
  price: number | string
  currency: string
  provider: string
  date: string
  unit: string | null
}

type HistoryPeriod = '15_days' | '1_month' | '3_months' | '1_year' | 'all'

export function PriceHistoryRangeFilters({
  selectedPeriod,
  onSelect,
}: {
  selectedPeriod: HistoryPeriod
  onSelect: (period: HistoryPeriod) => void
}) {
  const { t } = useTranslation()
  const periods = [
    ['15_days', t('products.detail.periods.15Days')],
    ['1_month', t('products.detail.periods.oneMonth')],
    ['3_months', t('products.detail.periods.threeMonths')],
    ['1_year', t('products.detail.periods.oneYear')],
    ['all', t('products.detail.periods.all')],
  ] as const

  return (
    <div role="group" aria-label={t('products.detail.historyPeriod')} className="flex w-full flex-nowrap gap-1.5 overflow-x-auto pb-1 xl:w-auto xl:shrink-0">
      {periods.map(([period, label]) => (
        <button
          key={period}
          type="button"
          aria-pressed={selectedPeriod === period}
          onClick={() => onSelect(period)}
          className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
            selectedPeriod === period
              ? 'border-cyan-400 bg-cyan-400 text-slate-950'
              : 'border-cyan-400/50 bg-transparent text-slate-200 hover:bg-cyan-400/10'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

type PriceHistoryResult = {
  productId: string
  period: HistoryPeriod
  history: PriceHistoryItem[]
  latestPrices: PriceHistoryItem[]
  error: boolean
}

type YAxisDomain = {
  min: number
  max: number
}

const EMPTY_PRICE_HISTORY: PriceHistoryItem[] = []

function providerProductKey(provider: ProviderProduct, index = 0) {
  if (provider.id != null) return String(provider.id)
  if (provider.provider_id !== undefined && provider.provider_id !== null) {
    return String(provider.provider_id)
  }

  return String(provider.id ?? index)
}

const CHART_WIDTH = 700
const CHART_HEIGHT = 220
const CHART_LEFT = 88
const CHART_RIGHT = 680
const CHART_TOP = 24
const CHART_BOTTOM = 196

function getNiceStep(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return 1
  }

  const exponent = Math.floor(Math.log10(value))
  const fraction = value / 10 ** exponent

  if (fraction <= 1) return 1 * 10 ** exponent
  if (fraction <= 2) return 2 * 10 ** exponent
  if (fraction <= 5) return 5 * 10 ** exponent
  return 10 * 10 ** exponent
}

function getYAxisDomain(values: number[]): YAxisDomain {
  if (values.length === 0) {
    return { min: 0, max: 1 }
  }

  const dataMin = Math.min(...values)
  const dataMax = Math.max(...values)

  if (dataMin === dataMax) {
    const padding = Math.max(1, dataMin * 0.1)
    return {
      min: Math.max(0, dataMin - padding),
      max: dataMax + padding,
    }
  }

  const range = dataMax - dataMin
  const rawMin = Math.max(0, dataMin - range * 0.2)
  const rawMax = dataMax + range * 0.25
  const majorStep = getNiceStep((rawMax - rawMin) / 4)
  const minorStep = Math.max(majorStep / 5, 0.01)
  const axisMin = Math.floor(rawMin / minorStep) * minorStep
  const axisMax = Math.ceil(rawMax / majorStep) * majorStep

  return {
    min: axisMin,
    max: axisMax > axisMin ? axisMax : axisMin + majorStep,
  }
}

function formatDate(value: string, locale: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }

  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(date)
}

function formatShortDate(value: string, locale: string, includeYear = false) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }

  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' as const } : {}),
    timeZone: 'UTC',
  }).format(date)
}

function formatCurrency(value: number, locale: string, currency = 'EUR') {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(value)
}

function formatCurrencySymbol(locale: string, currency = 'EUR') {
  return new Intl.NumberFormat(locale, { style: 'currency', currency })
    .formatToParts(0)
    .find((part) => part.type === 'currency')?.value ?? currency
}

export function formatAxisCurrency(value: number, locale: string, currency = 'EUR') {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(value)
}

function formatNormalizedCurrency(value: number, locale: string, currency = 'EUR') {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(value)
}

function presentationLabel(presentation: ProductPresentation, unknownLabel: string) {
  return presentation.unit && presentation.unit_measure
    ? `${presentation.unit.value} ${presentation.unit_measure.name}`
    : unknownLabel
}

export function ProductDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { isAuthenticated, role } = useAuth()
  const { t, locale } = useTranslation()
  const [product, setProduct] = useState<ProductDetail | null>(null)
  const [historyResult, setHistoryResult] = useState<PriceHistoryResult | null>(null)
  const [historyPeriod, setHistoryPeriod] = useState<HistoryPeriod>('15_days')
  const [selectedPresentation, setSelectedPresentation] = useState<number | null>(null)
  const [scraperIncidents, setScraperIncidents] = useState<ScraperIncident[]>([])
  const [activePoint, setActivePoint] = useState<ChartPoint | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isEditing, setIsEditing] = useState(false)
  const [editName, setEditName] = useState('')
  const [editProviders, setEditProviders] = useState<ProviderProduct[]>([])
  const [editingPresentationListingId, setEditingPresentationListingId] = useState<number | null>(null)
  const [isAddingPresentation, setIsAddingPresentation] = useState(false)
  const [editBrandId, setEditBrandId] = useState('')
  const [editCategoryId, setEditCategoryId] = useState('')
  const [brands, setBrands] = useState<CatalogOption[]>([])
  const [categories, setCategories] = useState<CatalogOption[]>([])
  const [actionMessage, setActionMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const currentHistoryResult = historyResult && historyResult.productId === id && historyResult.period === historyPeriod
    ? historyResult
    : null
  const allPriceHistory = currentHistoryResult?.history ?? EMPTY_PRICE_HISTORY
  const latestPrices = currentHistoryResult?.latestPrices ?? EMPTY_PRICE_HISTORY
  const historyLoading = currentHistoryResult === null
  const historyError = currentHistoryResult?.error ?? false

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login', { replace: true })
      return
    }

    let active = true
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    setProduct(null)
    setScraperIncidents([])

    if (!id) {
      setError('products.detail.productNotFound')
      setLoading(false)
      return () => {
        active = false
        controller.abort()
      }
    }

    const loadProductDetail = async () => {
      try {
        const productResponse = await apiClient.get(`/products/${id}`, { signal: controller.signal })
        if (!active) return

        const productPayload = productResponse.data as ProductDetail

        setProduct(productPayload)
        setSelectedPresentation(null)
        setEditName(productPayload.name)
        setEditProviders(productPayload.providers_products ?? [])
        setEditBrandId(String(productPayload.brand?.id ?? ''))
        setEditCategoryId(String(productPayload.category?.id ?? ''))
        try {
          const incidentsResponse = await apiClient.get(`/products/${id}/incidents`, { signal: controller.signal })
          if (active) {
            setScraperIncidents(Array.isArray(incidentsResponse.data) ? incidentsResponse.data : [])
          }
        } catch {
          if (active) setError('products.detail.incidentsLoadError')
        }
      } catch {
        if (active) setError('products.detail.productLoadError')
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadProductDetail()
    return () => {
      active = false
      controller.abort()
    }
  }, [id, isAuthenticated, navigate])

  useEffect(() => {
    if (!isAuthenticated || role !== 'admin') return

    let cancelled = false
    Promise.all([apiClient.get('/brands'), apiClient.get('/categories')])
      .then(([brandResponse, categoryResponse]) => {
        if (cancelled) return
        setBrands(Array.isArray(brandResponse.data) ? brandResponse.data : brandResponse.data.items ?? [])
        setCategories(Array.isArray(categoryResponse.data) ? categoryResponse.data : categoryResponse.data.items ?? [])
      })
      .catch(() => {
        if (!cancelled) setActionError('products.enrichment.loadError')
      })

    return () => {
      cancelled = true
    }
  }, [isAuthenticated, role])

  useEffect(() => {
    if (!isAuthenticated || !id) {
      return
    }

    let cancelled = false
    apiClient.get(`/products/${id}/price_history`, { params: { period: historyPeriod } })
      .then(({ data }) => {
        if (!cancelled) {
          const historyPayload = data as PriceHistoryPayload
          setHistoryResult({
            productId: id,
            period: historyPeriod,
            history: Array.isArray(historyPayload.price_history) ? historyPayload.price_history : [],
            latestPrices: Array.isArray(historyPayload.latest_prices) ? historyPayload.latest_prices : [],
            error: false,
          })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHistoryResult({ productId: id, period: historyPeriod, history: [], latestPrices: [], error: true })
        }
      })

    return () => {
      cancelled = true
    }
  }, [historyPeriod, id, isAuthenticated])

  const startEditing = () => {
    if (!product) return
    setEditName(product.name)
    setEditProviders(product.providers_products ?? [])
    setEditBrandId(String(product.brand?.id ?? ''))
    setEditCategoryId(String(product.category?.id ?? ''))
    setActionError(null)
    setActionMessage(null)
    setIsEditing(true)
  }

  const saveProduct = async () => {
    if (!id || !editName.trim()) return
    setIsSaving(true)
    setActionError(null)
    setActionMessage(null)
    try {
      const response = await apiClient.patch(
        `/products/${id}`,
        productDetailUpdatePayload(editName, editBrandId, editCategoryId, editProviders),
      )
      setProduct(response.data as ProductDetail)
      setIsEditing(false)
      setActionMessage(t('admin.productUpdated'))
    } catch (error: unknown) {
      const status = typeof error === 'object' && error !== null && 'response' in error
        ? (error as { response?: { status?: number } }).response?.status
        : undefined
      setActionError(status === 403 ? t('auth.errors.forbidden') : t('admin.updateError'))
    } finally {
      setIsSaving(false)
    }
  }

  const reassignListingPresentation = async (listing: ProviderProduct, presentationId: string) => {
    if (!id || String(listing.product_presentation_id) === presentationId) return
    if (!window.confirm(t('products.enrichment.reassignmentConfirm'))) return

    setActionError(null)
    try {
      await persistListingPresentation(id, listing.id, presentationId)
      window.location.reload()
    } catch (error: unknown) {
      const status = typeof error === 'object' && error !== null && 'response' in error
        ? (error as { response?: { status?: number } }).response?.status
        : undefined
      setActionError(status === 403 ? t('auth.errors.forbidden') : t('products.enrichment.saveError'))
    }
  }

  const deleteProduct = async () => {
    if (!id || !window.confirm(t('admin.deleteConfirm'))) return
    setActionError(null)
    try {
      await apiClient.delete(`/products/${id}`)
      navigate('/products', { replace: true })
    } catch (error: unknown) {
      const status = typeof error === 'object' && error !== null && 'response' in error
        ? (error as { response?: { status?: number } }).response?.status
        : undefined
      setActionError(status === 403 ? t('auth.errors.forbidden') : t('admin.deleteError'))
    }
  }

  const priceHistory = useMemo(
    () => priceHistoryForPresentation(allPriceHistory, selectedPresentation),
    [allPriceHistory, selectedPresentation],
  )

  const latestPriceByProvider = useMemo(
    () => latestPricesByListingPresentation(latestPrices),
    [latestPrices],
  )
  const availablePresentations = useMemo(
    () => presentationsWithOffers(product?.presentations ?? [], product?.providers_products ?? []),
    [product],
  )
  const visibleProviderProducts = useMemo(
    () => (product?.providers_products ?? []).filter((provider) => (
      selectedPresentation === null || provider.product_presentation_id === selectedPresentation
    )),
    [product, selectedPresentation],
  )
  const offerPriceCandidates = useMemo(() => visibleProviderProducts.map((provider) => {
    const presentation = product?.presentations.find((item) => item.id === provider.product_presentation_id)
    const latestPrice = latestPriceByProvider.get(
      listingPresentationPriceKey(provider.id, provider.product_presentation_id),
    )
    const packagePrice = latestPrice ? Number.parseFloat(String(latestPrice.price)) : Number.NaN
    const normalizedPrice = Number.isFinite(packagePrice)
      ? normalizePackagePrice(packagePrice, presentation)
      : null
    const active = !scraperIncidents.some((incident) => (
      incident.providers_product_id === provider.id &&
      incident.product_presentation_id === provider.product_presentation_id
    ))

    return {
      id: String(provider.id),
      packagePrice: Number.isFinite(packagePrice) ? packagePrice : null,
      normalizedPrice,
      normalizedUnit: presentation?.unit_measure?.normalized_unit ?? null,
      currency: latestPrice?.currency ?? 'EUR',
      active,
    }
  }), [latestPriceByProvider, product?.presentations, scraperIncidents, visibleProviderProducts])
  const bestPriceOfferIds = useMemo(
    () => calculateBestPriceOfferIds(offerPriceCandidates),
    [offerPriceCandidates],
  )

  const selectedPresentationDetails = product?.presentations.find((presentation) => presentation.id === selectedPresentation)
  const normalizedUnits = new Set(
    (product?.presentations ?? [])
      .filter((presentation) => normalizePackagePrice(1, presentation) !== null)
      .map((presentation) => presentation.unit_measure?.normalized_unit?.trim())
      .filter((unit): unit is string => Boolean(unit)),
  )
  const normalizedUnit = selectedPresentation === null
    ? normalizedUnits.size === 1 ? [...normalizedUnits][0] : null
    : null
  const chartAxisLegend = normalizedUnit
    ? `${formatCurrencySymbol(locale)}/${normalizedUnit}`
    : `${selectedPresentation === null ? t('products.detail.normalizedPrice') : t('products.detail.packagePrice')} · ${formatCurrencySymbol(locale)}`
  const previousIncidents = useMemo(() => {
    if (!product) {
      return []
    }

    return scraperIncidents.filter((incident) => (
      (selectedPresentation === null || incident.product_presentation_id === selectedPresentation) &&
      !(product.providers_products ?? []).some(
        (listing) => listing.id === incident.providers_product_id &&
          listing.product_presentation_id === incident.product_presentation_id,
      )
    ))
  }, [product, scraperIncidents, selectedPresentation])

  const chartPoints = useMemo(() => {
    const chartHistory = priceHistory
      .flatMap((entry) => {
        const packagePrice = Number.parseFloat(String(entry.price))
        const presentation = selectedPresentation === null
          ? product?.presentations.find((item) => item.id === entry.product_presentation_id)
          : selectedPresentationDetails
        const normalizedPrice = normalizePackagePrice(packagePrice, presentation)
        if (
          selectedPresentation === null &&
          normalizedUnit &&
          (normalizedPrice === null || presentation?.unit_measure?.normalized_unit?.trim() !== normalizedUnit)
        ) {
          return []
        }
        const numericPrice = priceForHistoryDisplay(packagePrice, presentation, selectedPresentation === null)
        return [{
          created_at: entry.created_at,
          timestamp: new Date(entry.created_at).getTime(),
          currency: entry.currency ?? 'EUR',
          provider: entry.provider_name ?? 'Proveedor',
          date: formatDate(entry.created_at, locale),
          unit: selectedPresentation === null && normalizedPrice !== null
            ? presentation?.unit_measure?.normalized_unit?.trim() ?? null
            : null,
          price: numericPrice,
        }]
      })
    const minimumPriceHistory = minimumPricePerWindow(chartHistory)
    const sortedEntries = downsamplePriceHistory(minimumPriceHistory, historyPeriod)
      .map((entry) => ({
        timestamp: new Date(entry.created_at).getTime(),
        price: entry.price,
        currency: entry.currency ?? 'EUR',
        provider: entry.provider,
        date: formatDate(entry.created_at, locale),
        unit: entry.unit,
        y: Number(entry.price),
      }))

    if (sortedEntries.length === 0) {
      return [] as ChartPoint[]
    }

    const domain = getYAxisDomain(sortedEntries.map((item) => item.y))
    const range = domain.max - domain.min || 1
    const firstTimestamp = sortedEntries[0].timestamp
    const timeRange = sortedEntries[sortedEntries.length - 1].timestamp - firstTimestamp

    return sortedEntries.map((entry) => {
      const x = timeRange > 0
        ? CHART_LEFT + ((entry.timestamp - firstTimestamp) / timeRange) * (CHART_RIGHT - CHART_LEFT)
        : (CHART_LEFT + CHART_RIGHT) / 2
      const normalized = (entry.y - domain.min) / range
      const y = CHART_BOTTOM - normalized * (CHART_BOTTOM - CHART_TOP)

      return {
        x,
        y,
        timestamp: entry.timestamp,
        value: entry.y,
        price: entry.price,
        currency: entry.currency,
        provider: entry.provider,
        date: entry.date,
        unit: entry.unit,
      } satisfies ChartPoint
    })
  }, [historyPeriod, locale, normalizedUnit, priceHistory, product?.presentations, selectedPresentation, selectedPresentationDetails])

  const xAxisTicks = useMemo(() => {
    if (chartPoints.length === 0) return []

    const firstTimestamp = chartPoints[0].timestamp
    const lastTimestamp = chartPoints[chartPoints.length - 1].timestamp
    const hasSingleTimestamp = firstTimestamp === lastTimestamp
    const tickCount = hasSingleTimestamp ? 1 : 5
    const includeYear = historyPeriod === '1_year' ||
      historyPeriod === 'all' ||
      new Date(firstTimestamp).getUTCFullYear() !== new Date(lastTimestamp).getUTCFullYear()

    return Array.from({ length: tickCount }, (_, index) => {
      const ratio = hasSingleTimestamp ? 0.5 : index / (tickCount - 1)
      const timestamp = firstTimestamp + ratio * (lastTimestamp - firstTimestamp)
      const x = CHART_LEFT + ratio * (CHART_RIGHT - CHART_LEFT)

      return {
        x,
        label: formatShortDate(new Date(timestamp).toISOString(), locale, includeYear),
      }
    })
  }, [chartPoints, historyPeriod, locale])

  const chartPath = useMemo(() => chartPoints.map((point, index) => (
    index === 0 ? `M ${point.x} ${point.y}` : `H ${point.x} V ${point.y}`
  )).join(' '), [chartPoints])

  const chartAreaPath = useMemo(() => {
    if (chartPoints.length === 0) return ''

    const [firstPoint, ...remainingPoints] = chartPoints
    const steps = remainingPoints.map((point) => `H ${point.x} V ${point.y}`).join(' ')
    return `M ${firstPoint.x} ${CHART_BOTTOM} V ${firstPoint.y} ${steps} V ${CHART_BOTTOM} Z`
  }, [chartPoints])

  const yDomain = useMemo(() => getYAxisDomain(chartPoints.map((point) => point.value)), [chartPoints])
  const valueRange = yDomain.max - yDomain.min || 1
  const yAxisTicks = Array.from({ length: 5 }, (_, index) => {
    const ratio = index / 4
    const value = yDomain.max - ratio * valueRange
    const y = CHART_TOP + ratio * (CHART_BOTTOM - CHART_TOP)
    const label = formatAxisCurrency(value, locale, chartPoints[0]?.currency || 'EUR')

    return { label, y }
  })

  return (
    <div className="scoopy-page space-y-6">
      <button
        type="button"
        onClick={() => navigate('/products')}
        className="inline-flex items-center gap-2 px-1 py-1 text-sm font-medium text-cyan-300 transition hover:text-cyan-200"
      >
        <ArrowLeft className="h-4 w-4" />
        {t('products.detail.backToProducts')}
      </button>

      {loading ? (
        <div className="scoopy-panel p-10 text-center text-slate-300">{t('common.loading')}</div>
      ) : null}

      {error ? <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">{t(error)}</div> : null}

      {!loading && !error && product ? (
        <>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              {isEditing ? (
                <input
                  aria-label={t('products.detail.name')}
                  value={editName}
                  onChange={(event) => setEditName(event.target.value)}
                  className="scoopy-field w-full max-w-3xl px-3 py-2 text-3xl font-semibold"
                />
              ) : (
                <h1 className="text-3xl font-bold tracking-tight text-slate-50 sm:text-4xl">{product.name}</h1>
              )}
              {!isEditing ? <p className="mt-2 text-sm text-slate-400">{t('products.detail.refreshInfo')}</p> : null}
            </div>
          </div>

          <section className="scoopy-panel flex flex-col gap-5 p-4 sm:flex-row sm:items-center sm:p-5">
            <ProductImage
              key={String(product.id)}
              src={product.image_url}
              alt={product.name}
              className="h-24 w-24 shrink-0 rounded-2xl border border-white/10 bg-slate-950/40 object-contain p-1 sm:h-28 sm:w-28"
            />
            <div className="grid min-w-0 flex-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 xl:items-center xl:gap-0">
              <div className="min-w-0 xl:px-5">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{t('products.enrichment.brand')}</p>
                {isEditing ? (
                  <select
                    aria-label={t('products.enrichment.brand')}
                    value={editBrandId}
                    onChange={(event) => setEditBrandId(event.target.value)}
                    className="scoopy-field mt-1 w-full min-w-36 px-3 py-2 text-sm"
                  >
                    <option value="">—</option>
                    {brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
                  </select>
                ) : <p className="mt-1 truncate text-base font-medium text-slate-100">{product.brand?.name ?? '—'}</p>}
              </div>
              <div className="min-w-0 border-white/10 sm:border-l xl:px-5">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{t('products.enrichment.category')}</p>
                {isEditing ? (
                  <select
                    aria-label={t('products.enrichment.category')}
                    value={editCategoryId}
                    onChange={(event) => setEditCategoryId(event.target.value)}
                    className="scoopy-field mt-1 w-full min-w-36 px-3 py-2 text-sm"
                  >
                    <option value="">—</option>
                    {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                  </select>
                ) : <p className="mt-1 truncate text-base font-medium text-slate-100">{product.category?.name ?? '—'}</p>}
              </div>
              <div className="border-white/10 sm:border-l xl:px-5">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{t('products.detail.offers')}</p>
                <p className="mt-1 text-base font-semibold text-cyan-200">{t('products.detail.offerCount', { count: product.providers_products?.length ?? 0 })}</p>
              </div>
              <div className="min-w-0 border-white/10 sm:border-l xl:px-5">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{t('products.detail.identifier')}</p>
                <p className="mt-1 break-all text-sm font-medium text-slate-100" title={String(product.id)}>{String(product.id)}</p>
              </div>
            </div>
            <ProductAdminActions
              role={role}
              isEditing={isEditing}
              isSaving={isSaving}
              onEdit={startEditing}
              onSave={() => void saveProduct()}
              onCancel={() => setIsEditing(false)}
              onDelete={() => void deleteProduct()}
            />
          </section>

          {actionMessage ? <p className="rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-300">{actionMessage}</p> : null}
          {actionError ? <p className="rounded-xl bg-rose-500/10 p-3 text-sm text-rose-300">{actionError}</p> : null}

          {previousIncidents.length > 0 ? (
            <section className="scoopy-panel p-4 text-sm text-rose-300">
              <p>{t('products.enrichment.previousIncidents')}</p>
              <ul>{previousIncidents.map((incident) => <li key={`${incident.provider_id}-${incident.providers_product_id}-${incident.created_at}`}>
                {incident.provider_name ?? t('products.detail.provider')} · {formatDate(incident.created_at, locale)}
              </li>)}</ul>
            </section>
          ) : null}

          <section className="scoopy-panel p-4 sm:p-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-2xl font-semibold">{t('products.detail.offersByProvider')}</h2>
                <p className="mt-1 text-sm text-slate-400">{t('products.detail.providersComparisonHint')}</p>
              </div>
              {role === 'admin' ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingPresentationListingId(null)
                    setIsAddingPresentation((current) => !current)
                  }}
                  className="scoopy-secondary-button inline-flex items-center gap-2 px-3 py-2 text-sm"
                >
                  <Plus className="h-4 w-4" />{t('products.enrichment.addPresentation')}
                </button>
              ) : null}
            </div>

            {isAddingPresentation ? (
              <InlinePresentationEditor
                productId={product.id}
                presentation={null}
                onCancel={() => setIsAddingPresentation(false)}
                onSaved={() => window.location.reload()}
              />
            ) : null}

            <div className="mt-5 flex gap-2 overflow-x-auto border-b border-white/10 pb-3">
              <button
                type="button"
                aria-pressed={selectedPresentation === null}
                onClick={() => setSelectedPresentation(null)}
                className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition ${
                  selectedPresentation === null
                    ? 'border-cyan-400 bg-cyan-400 text-slate-950'
                    : 'border-cyan-400/50 text-slate-200 hover:bg-cyan-400/10'
                }`}
              >
                {t('products.detail.allOffers', { count: product.providers_products?.length ?? 0 })}
              </button>
              {availablePresentations.map((presentation) => (
                <button
                  key={presentation.id}
                  type="button"
                  aria-pressed={selectedPresentation === presentation.id}
                  onClick={() => setSelectedPresentation(presentation.id)}
                  className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition ${
                    selectedPresentation === presentation.id
                      ? 'border-cyan-400 bg-cyan-400 text-slate-950'
                      : 'border-cyan-400/50 text-slate-200 hover:bg-cyan-400/10'
                  }`}
                >
                  {presentationLabel(presentation, t('products.enrichment.unknown'))}
                </button>
              ))}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {(product.providers_products ?? [])
                .filter((provider) => selectedPresentation === null || provider.product_presentation_id === selectedPresentation)
                .map((provider, index) => {
                  const providerKey = providerProductKey(provider, index)
                  const providerName = provider.provider_name ?? t('products.detail.provider')
                  const presentation = product.presentations.find((item) => item.id === provider.product_presentation_id)
                  const incident = scraperIncidents.find(
                    (item) => item.providers_product_id === provider.id && item.product_presentation_id === provider.product_presentation_id,
                  )
                  const latestPrice = latestPriceByProvider.get(
                    listingPresentationPriceKey(provider.id, provider.product_presentation_id),
                  )
                  const numericPrice = latestPrice ? Number.parseFloat(String(latestPrice.price)) : Number.NaN
                  const normalizedPrice = Number.isFinite(numericPrice)
                    ? normalizePackagePrice(numericPrice, presentation)
                    : null
                  const normalizedUnitForListing = presentation?.unit_measure?.normalized_unit
                  const isActive = !incident
                  const isBestPrice = bestPriceOfferIds.has(String(provider.id))
                  const ssnEditor = isEditing ? (
                    <input
                      aria-label={`${providerName} SSN`}
                      value={editProviders.find((item, itemIndex) => providerProductKey(item, itemIndex) === providerKey)?.ssn ?? ''}
                      onChange={(event) => setEditProviders((current) => current.map((item, itemIndex) => providerProductKey(item, itemIndex) === providerKey ? { ...item, ssn: event.target.value } : item))}
                      className="scoopy-field mt-1 w-full px-2 py-1 text-xs"
                    />
                  ) : undefined
                  const packagePrice = isActive && latestPrice && Number.isFinite(numericPrice)
                    ? formatCurrency(numericPrice, locale, latestPrice.currency ?? 'EUR')
                    : t('products.detail.noPrice')
                  const normalizedPriceText = isActive && latestPrice && normalizedPrice !== null && normalizedUnitForListing
                    ? `${formatNormalizedCurrency(normalizedPrice, locale, latestPrice.currency ?? 'EUR')}/${normalizedUnitForListing}`
                    : null

                  return (
                    <ProviderOfferCard
                      key={providerKey}
                      providerName={providerName}
                      ssn={provider.ssn}
                      ssnEditor={ssnEditor}
                      presentationControl={(
                        <PresentationAdminControls
                          role={role}
                          providerName={providerName}
                          currentPresentation={presentation}
                          presentations={product.presentations}
                          editing={editingPresentationListingId === provider.id}
                          onReassign={(presentationId) => void reassignListingPresentation(provider, presentationId)}
                          onEdit={() => {
                            setIsAddingPresentation(false)
                            setEditingPresentationListingId((current) => current === provider.id ? null : provider.id)
                          }}
                        />
                      )}
                      packagePrice={packagePrice}
                      normalizedPrice={normalizedPriceText}
                      active={isActive}
                      isBestPrice={isBestPrice}
                      incidentSince={incident ? formatDate(incident.created_at, locale) : null}
                      priceDate={!incident && latestPrice ? formatDate(latestPrice.created_at, locale) : null}
                      >
                      {role === 'admin' && editingPresentationListingId === provider.id && presentation ? (
                        <InlinePresentationEditor
                          productId={product.id}
                          presentation={presentation}
                          onCancel={() => setEditingPresentationListingId(null)}
                          onSaved={() => window.location.reload()}
                        />
                      ) : null}
                    </ProviderOfferCard>
                  )
                })}
            </div>
            {visibleProviderProducts.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-slate-400">
                {t('products.detail.noProviders')}
              </p>
            ) : null}
            <p className="mt-4 text-xs text-slate-500">{t('products.detail.normalizationNotice')}</p>
            {role === 'admin' ? (
              <details className="mt-5 border-t border-white/10 pt-4">
                <summary className="cursor-pointer text-sm font-medium text-slate-300 hover:text-cyan-200">{t('products.detail.adminTools')}</summary>
                <ProductEnrichment
                  product={product}
                  onChanged={() => window.location.reload()}
                  showCatalogFields={false}
                  showPresentationFields={false}
                />
              </details>
            ) : null}
          </section>

          <section className="scoopy-panel p-4 sm:p-6">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div className="min-w-0 shrink-0">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-cyan-400" />
                  <h2 className="text-2xl font-semibold">{t('products.detail.priceHistory')}</h2>
                </div>
              </div>
              <PriceHistoryRangeFilters
                selectedPeriod={historyPeriod}
                onSelect={(period) => {
                  setActivePoint(null)
                  setHistoryPeriod(period)
                }}
              />
            </div>

            {historyLoading ? (
              <p className="mt-4 text-sm text-slate-400">{t('common.loading')}</p>
            ) : historyError ? (
              <p className="mt-4 text-sm text-rose-300">{t('products.detail.historyLoadError')}</p>
            ) : chartPoints.length > 0 ? (
              <div className="mt-5 rounded-2xl border border-white/10 bg-slate-950/25 p-2 sm:p-4">
                <div className="relative">
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 px-2 pt-3 pb-1 shadow-inner shadow-slate-200/50 sm:px-4">
                    <svg role="img" aria-label={t('products.detail.priceHistory')} viewBox="0 0 700 220" preserveAspectRatio="none" className="h-[280px] w-full sm:h-[340px]">
                      <defs>
                        <linearGradient id="price-history-area-gradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.18" />
                          <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.015" />
                        </linearGradient>
                      </defs>
                    {xAxisTicks.map((tick, index) => (
                      <line
                        key={`x-grid-${index}`}
                        x1={tick.x}
                        y1={CHART_TOP}
                        x2={tick.x}
                        y2={CHART_BOTTOM}
                        stroke="#cbd5e1"
                        strokeDasharray="1 6"
                        strokeLinecap="round"
                      />
                    ))}

                    {yAxisTicks.map((tick, index) => (
                      <g key={`y-axis-tick-${index}`}>
                        <line x1={CHART_LEFT} y1={tick.y} x2={CHART_RIGHT} y2={tick.y} stroke="#cbd5e1" strokeWidth="1" />
                        <text
                          x={CHART_LEFT - 8}
                          y={tick.y + 4}
                          fill="#475569"
                          fontSize="9"
                          textAnchor="end"
                        >
                          {tick.label}
                        </text>
                      </g>
                    ))}

                    <path d={chartAreaPath} fill="url(#price-history-area-gradient)" />
                    <path
                      d={chartPath}
                      fill="none"
                      stroke="#06b6d4"
                      strokeWidth="3"
                      strokeLinejoin="miter"
                    />

                    {chartPoints.map((point) => (
                      <g key={`${point.date}-${point.provider}-${point.x}`}>
                        <circle cx={point.x} cy={point.y} r="3.5" fill="#ecfeff" stroke="#0891b2" strokeWidth="2" />
                        <circle
                          cx={point.x}
                          cy={point.y}
                          r="10"
                          fill="transparent"
                          stroke="transparent"
                          className="cursor-pointer"
                          aria-label={`${point.provider}, ${point.date}`}
                          onMouseEnter={() => setActivePoint(point)}
                          onMouseLeave={() => setActivePoint(null)}
                        />
                      </g>
                    ))}

                    {xAxisTicks.map((tick, index) => (
                      <text
                        key={`x-label-${index}`}
                        x={tick.x}
                        y="214"
                        fill="#64748b"
                        fontSize="11"
                        textAnchor={
                          xAxisTicks.length === 1 || (index > 0 && index < xAxisTicks.length - 1)
                            ? 'middle'
                            : index === 0
                              ? 'start'
                              : 'end'
                        }
                      >
                        {tick.label}
                      </text>
                    ))}
                    </svg>
                  </div>

                  {activePoint ? (
                    <div
                      className="pointer-events-none absolute z-10 max-w-56 rounded-lg border border-cyan-200 bg-white/95 px-3 py-2 text-xs text-slate-800 shadow-xl shadow-slate-900/15"
                      style={{
                        left: `${(activePoint.x / CHART_WIDTH) * 100}%`,
                        top: `calc(${(activePoint.y / CHART_HEIGHT) * 100}% - 8px)`,
                        transform:
                          activePoint.x >= CHART_WIDTH - 120
                            ? 'translate(calc(-100% - 12px), -50%)'
                            : 'translate(12px, -50%)',
                      }}
                    >
                      <p className="font-semibold">
                        {activePoint.unit
                          ? formatNormalizedCurrency(activePoint.value, locale, activePoint.currency || 'EUR')
                          : formatCurrency(activePoint.value, locale, activePoint.currency || 'EUR')}
                        {activePoint.unit ? `/${activePoint.unit}` : ''}
                      </p>
                      <p>{activePoint.provider}</p>
                      <p className="text-slate-500">{activePoint.date}</p>
                    </div>
                  ) : null}
                </div>
                <div className="mt-3 flex justify-center">
                  <span className="inline-flex items-center gap-2 rounded-lg border border-cyan-200 bg-cyan-50 px-3 py-1.5 text-xs font-medium text-cyan-900">
                    <span className="h-2 w-2 rounded-full bg-cyan-600" />
                    {chartAxisLegend}
                  </span>
                </div>
              </div>
            ) : (
              <p className="mt-6 rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-slate-400">
                {t('products.detail.noHistory')}
              </p>
            )}
          </section>
        </>
      ) : null}
    </div>
  )
}
