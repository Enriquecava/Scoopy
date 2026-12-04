import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, PackageOpen, Pencil, Save, Trash2, TrendingUp, X } from 'lucide-react'
import { apiClient } from '../../../shared/api/client'
import { useAuth } from '../../../app/providers/AuthProvider'
import { useTranslation } from '../../../shared/i18n'
import { ProductEnrichment } from '../components/ProductEnrichment'
import {
  latestPricesByListingPresentation,
  listingPresentationPriceKey,
  normalizePackagePrice,
  priceForHistoryDisplay,
  priceHistoryForPresentation,
} from '../utils/priceNormalization'
import { downsamplePriceHistory, minimumPricePerWindow } from '../utils/downsamplePriceHistory'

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
  providers_products?: ProviderProduct[]
  brand: { id: number; name: string } | null
  category: { id: number; name: string } | null
  presentations: ProductPresentation[]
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

const CHART_WIDTH = 620
const CHART_HEIGHT = 220
const CHART_LEFT = 44
const CHART_RIGHT = 596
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

function formatAxisNumber(value: number, locale: string) {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }).format(value)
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

    if (!id) {
      setError('products.detail.productNotFound')
      setLoading(false)
      return
    }

    const loadProductDetail = async () => {
      try {
        const productResponse = await apiClient.get(`/products/${id}`)

        const productPayload = productResponse.data as ProductDetail

        setProduct(productPayload)
        setSelectedPresentation(null)
        setEditName(productPayload.name)
        setEditProviders(productPayload.providers_products ?? [])
        try {
          const incidentsResponse = await apiClient.get(`/products/${id}/incidents`)
          setScraperIncidents(Array.isArray(incidentsResponse.data) ? incidentsResponse.data : [])
        } catch {
          setError('products.detail.incidentsLoadError')
        }
      } catch {
        setError('products.detail.productLoadError')
      } finally {
        setLoading(false)
      }
    }

    void loadProductDetail()
  }, [id, isAuthenticated, navigate])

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
      const response = await apiClient.patch(`/products/${id}`, {
        product: {
          name: editName.trim(),
          providers_products_attributes: editProviders.map((provider) => ({
            provider_id: provider.provider_id,
            id: provider.id,
            ssn: provider.ssn?.trim() ?? '',
          })),
        },
      })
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

  const lastFetchedAt = useMemo(() => {
    if (priceHistory.length === 0) {
      return null
    }

    const latestEntry = [...priceHistory].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    )[0]

    return latestEntry ? formatDate(latestEntry.created_at, locale) : null
  }, [locale, priceHistory])

  const latestPriceByProvider = useMemo(
    () => latestPricesByListingPresentation(latestPrices),
    [latestPrices],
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
    const label = formatAxisNumber(value, locale)

    return { label, y }
  })

  return (
    <div className="scoopy-page space-y-6">
      <button
        type="button"
        onClick={() => navigate('/products')}
        className="scoopy-secondary-button inline-flex items-center gap-2 px-3 py-2 text-sm"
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
          <section className="scoopy-panel p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm uppercase tracking-[0.35em] text-cyan-400">{t('products.detail.productLabel')}</p>
                <h2 className="mt-2 text-2xl font-semibold">{product.name}</h2>
                <p className="mt-2 text-sm text-slate-400">{[product.brand?.name, product.category?.name].filter(Boolean).join(' · ')}</p>
                <p className="mt-2 text-sm text-slate-400">{t('products.detail.refreshInfo')}</p>
              </div>
              {role === 'admin' ? (
                <div className="flex gap-2">
                  {isEditing ? (
                    <>
                      <button type="button" onClick={() => setIsEditing(false)} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm text-slate-300"><X className="h-4 w-4" />{t('admin.cancel')}</button>
                      <button type="button" onClick={() => void saveProduct()} disabled={isSaving} className="scoopy-primary-button px-3 py-2 text-sm"><Save className="h-4 w-4" />{isSaving ? t('admin.savingProduct') : t('admin.saveProduct')}</button>
                    </>
                  ) : (
                    <>
                      <button type="button" onClick={startEditing} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm text-slate-300"><Pencil className="h-4 w-4" />{t('admin.editProduct')}</button>
                      <button type="button" onClick={() => void deleteProduct()} className="inline-flex items-center gap-2 rounded-xl border border-rose-500/30 px-3 py-2 text-sm text-rose-300"><Trash2 className="h-4 w-4" />{t('admin.deleteProduct')}</button>
                    </>
                  )}
                </div>
              ) : null}
              <div className="rounded-2xl border border-cyan-500/20 bg-cyan-500/10 px-4 py-3 text-sm text-cyan-300">
                <div className="flex items-center gap-2">
                  <PackageOpen className="h-4 w-4" />
                  <span>{t('products.detail.offerCount', { count: product.providers_products?.length ?? 0 })}</span>
                </div>
              </div>
            </div>

            <div className="mt-6">
              <div className="scoopy-inset p-5">
                <h3 className="text-lg font-semibold">{t('products.detail.productInfo')}</h3>
                <dl className="mt-4 space-y-3 text-sm text-slate-300">
                  <div className="flex justify-between gap-4 border-b border-white/10 pb-3">
                    <dt className="text-slate-400">{t('products.detail.name')}</dt>
                    <dd className="font-medium text-slate-100">{isEditing ? <input value={editName} onChange={(event) => setEditName(event.target.value)} className="scoopy-field px-2 py-1 text-right" /> : product.name}</dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-white/10 pb-3">
                    <dt className="text-slate-400">{t('products.detail.identifier')}</dt>
                    <dd className="font-medium text-slate-100">{String(product.id)}</dd>
                  </div>
                </dl>
              </div>
            </div>
          </section>

          <section className="scoopy-panel p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h3 className="text-xl font-semibold">{t('products.detail.providers')}</h3>
                <p className="mt-1 text-sm text-slate-400">{t('products.detail.providersComparisonHint')}</p>
              </div>
              <label className="block text-sm text-slate-300">
                {t('products.enrichment.presentation')}
                <select
                  value={selectedPresentation ?? ''}
                  onChange={(event) => setSelectedPresentation(event.target.value ? Number(event.target.value) : null)}
                  className="scoopy-field mt-2 block w-full p-2 sm:min-w-64"
                >
                  <option value="">{t('products.detail.allPresentations')}</option>
                  {product.presentations.map((presentation) => (
                    <option key={presentation.id} value={presentation.id}>
                      {presentationLabel(presentation, t('products.enrichment.unknown'))}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-4 flex gap-2 overflow-x-auto pb-2">
              <button
                type="button"
                aria-pressed={selectedPresentation === null}
                onClick={() => setSelectedPresentation(null)}
                className={`shrink-0 rounded-full border px-4 py-2 text-xs transition ${
                  selectedPresentation === null
                    ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
                    : 'border-white/10 text-slate-300 hover:bg-white/5'
                }`}
              >
                {t('products.detail.allOffers', { count: product.providers_products?.length ?? 0 })}
              </button>
              {product.presentations.map((presentation) => (
                <button
                  key={presentation.id}
                  type="button"
                  aria-pressed={selectedPresentation === presentation.id}
                  onClick={() => setSelectedPresentation(presentation.id)}
                  className={`shrink-0 rounded-full border px-4 py-2 text-xs transition ${
                    selectedPresentation === presentation.id
                      ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
                      : 'border-white/10 text-slate-300 hover:bg-white/5'
                  }`}
                >
                  {presentationLabel(presentation, t('products.enrichment.unknown'))}
                </button>
              ))}
            </div>

            <div className="mt-3 hidden grid-cols-[1.4fr_1fr_1fr_1.2fr_auto] gap-4 border-b border-white/10 px-4 pb-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500 md:grid">
              <span>{t('products.detail.provider')}</span>
              <span>{t('products.detail.presentation')}</span>
              <span>{t('products.detail.packagePrice')}</span>
              <span>{t('products.detail.normalizedPrice')}</span>
              <span>{t('products.detail.status')}</span>
            </div>

            <div className="mt-3 space-y-3">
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

                  return (
                    <article
                      key={providerKey}
                      className="scoopy-inset grid gap-3 p-4 md:grid-cols-[1.4fr_1fr_1fr_1.2fr_auto] md:items-center md:gap-4"
                    >
                      <div className="flex min-w-0 items-center justify-between gap-3 md:block">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-100">{providerName}</p>
                          {isEditing ? (
                            <input
                              aria-label={`${providerName} SSN`}
                              value={editProviders.find((item, itemIndex) => providerProductKey(item, itemIndex) === providerKey)?.ssn ?? ''}
                              onChange={(event) => setEditProviders((current) => current.map((item, itemIndex) => providerProductKey(item, itemIndex) === providerKey ? { ...item, ssn: event.target.value } : item))}
                              className="scoopy-field mt-1 w-full px-2 py-1 text-sm"
                            />
                          ) : (
                            <p className="mt-1 truncate text-xs text-slate-500">SSN: {provider.ssn ?? 'N/A'}</p>
                          )}
                        </div>
                        <span
                          className={`group relative inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs md:hidden ${
                            isActive ? 'bg-emerald-500/10 text-emerald-300' : 'bg-rose-500/10 text-rose-300'
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${isActive ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                          {isActive ? t('products.detail.active') : t('products.detail.inactive')}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase tracking-wide text-slate-500 md:hidden">{t('products.detail.presentation')}</span>
                        <p className="text-sm text-slate-200">{presentation ? presentationLabel(presentation, t('products.enrichment.unknown')) : t('products.enrichment.unknown')}</p>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase tracking-wide text-slate-500 md:hidden">{t('products.detail.packagePrice')}</span>
                        <p className="font-semibold text-slate-100">
                          {isActive && latestPrice && Number.isFinite(numericPrice)
                            ? formatCurrency(numericPrice, locale, latestPrice.currency ?? 'EUR')
                            : t('products.detail.noPrice')}
                        </p>
                        {isActive && latestPrice ? (
                          <p className="mt-1 text-xs text-slate-500">
                            {t('products.detail.priceObtainedAt')}: {formatDate(latestPrice.created_at, locale)}
                          </p>
                        ) : null}
                      </div>
                      <div>
                        <span className="text-[10px] uppercase tracking-wide text-slate-500 md:hidden">{t('products.detail.normalizedPrice')}</span>
                        {isActive && latestPrice && normalizedPrice !== null && normalizedUnitForListing ? (
                          <>
                            <p className="font-semibold text-cyan-200">
                              {formatNormalizedCurrency(normalizedPrice, locale, latestPrice.currency ?? 'EUR')}/{normalizedUnitForListing}
                            </p>
                            <p className="mt-1 text-xs text-slate-500">{t('products.detail.normalizedPriceHint')}</p>
                          </>
                        ) : (
                          <p className="text-sm text-slate-500">—</p>
                        )}
                      </div>
                      <span
                        className={`group relative hidden w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs md:inline-flex ${
                          isActive ? 'bg-emerald-500/10 text-emerald-300' : 'bg-rose-500/10 text-rose-300'
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${isActive ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                        {isActive ? t('products.detail.active') : t('products.detail.inactive')}
                        {incident ? (
                          <span className="pointer-events-none absolute right-0 top-full z-20 mt-2 w-max rounded-lg border border-white/10 bg-slate-800 px-3 py-2 text-xs font-normal text-slate-100 opacity-0 shadow-xl transition-opacity group-hover:opacity-100">
                            {t('products.detail.incidentSince')}: {formatDate(incident.created_at, locale)}
                          </span>
                        ) : null}
                      </span>
                    </article>
                  )
                })}
              {(product.providers_products ?? []).filter((provider) =>
                selectedPresentation === null || provider.product_presentation_id === selectedPresentation,
              ).length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-slate-400">
                  {t('products.detail.noProviders')}
                </p>
              ) : null}
            </div>
            <p className="mt-4 text-xs text-slate-500">{t('products.detail.normalizationNotice')}</p>
          </section>

          <section className="scoopy-panel p-6">
            {previousIncidents.length > 0 ? (
              <div className="mt-4 text-sm text-rose-300">
                <p>{t('products.enrichment.previousIncidents')}</p>
                <ul>
                  {previousIncidents.map((incident) => <li key={`${incident.provider_id}-${incident.providers_product_id}-${incident.created_at}`}>
                    {incident.provider_name ?? t('products.detail.provider')} · {formatDate(incident.created_at, locale)}
                  </li>)}
                </ul>
              </div>
            ) : null}
            {role === 'admin' ? <ProductEnrichment product={product} onChanged={() => window.location.reload()} /> : null}
          </section>

          {actionMessage ? <p className="rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-300">{actionMessage}</p> : null}
          {actionError ? <p className="rounded-xl bg-rose-500/10 p-3 text-sm text-rose-300">{actionError}</p> : null}

          <section className="scoopy-panel p-6">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-cyan-400" />
              <h3 className="text-xl font-semibold">{t('products.detail.priceHistory')}</h3>
            </div>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm text-slate-400">{t('products.detail.historyPeriod')}</span>
              <div role="group" aria-label={t('products.detail.historyPeriod')} className="flex flex-wrap gap-1.5">
                {([
                  ['15_days', t('products.detail.periods.15Days')],
                  ['1_month', t('products.detail.periods.oneMonth')],
                  ['3_months', t('products.detail.periods.threeMonths')],
                  ['1_year', t('products.detail.periods.oneYear')],
                  ['all', t('products.detail.periods.all')],
                ] as const).map(([period, label]) => (
                  <button
                    key={period}
                    type="button"
                    aria-pressed={historyPeriod === period}
                    onClick={() => {
                      setActivePoint(null)
                      setHistoryPeriod(period)
                    }}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                      historyPeriod === period
                        ? 'border-cyan-400 bg-cyan-500 text-white shadow-sm shadow-cyan-500/20'
                        : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-cyan-400/40 hover:text-cyan-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {historyLoading ? (
              <p className="mt-4 text-sm text-slate-400">{t('common.loading')}</p>
            ) : historyError ? (
              <p className="mt-4 text-sm text-rose-300">{t('products.detail.historyLoadError')}</p>
            ) : chartPoints.length > 0 ? (
              <div className="mt-6 rounded-2xl border border-white/10 bg-slate-950/35 p-4 sm:p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/60 px-4 py-3 text-sm text-slate-300">
                  <div>
                    <span className="font-medium text-slate-100">{t('products.detail.groupedPriceMovement')}</span>
                    <p className="mt-1 text-xs text-slate-400">{t('products.detail.groupedPriceMovementHint')}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-slate-100">{t('products.detail.lastUpdated')}: {lastFetchedAt ?? '—'}</p>
                    <p className="text-xs text-slate-400">{t('products.detail.refreshInfo')}</p>
                  </div>
                </div>

                <div className="relative">
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 px-2 pt-3 pb-1 shadow-inner shadow-slate-200/50 sm:px-4">
                    <svg viewBox="0 0 620 220" preserveAspectRatio="none" className="h-64 w-full">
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
                      <text
                        key={`y-axis-tick-${index}`}
                        x={CHART_LEFT - 8}
                        y={tick.y + 4}
                        fill="#64748b"
                        fontSize="9"
                        textAnchor="end"
                      >
                        {tick.label}
                      </text>
                    ))}

                    <path d={chartAreaPath} fill="url(#price-history-area-gradient)" />
                    <path
                      d={chartPath}
                      fill="none"
                      stroke="#0891b2"
                      strokeWidth="2.75"
                      strokeLinejoin="miter"
                    />

                    {chartPoints.map((point) => (
                      <g key={`${point.date}-${point.provider}-${point.x}`}>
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
              <p className="mt-4 text-sm text-slate-400">{t('products.detail.noHistory')}</p>
            )}
          </section>
        </>
      ) : null}
    </div>
  )
}
