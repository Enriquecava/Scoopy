import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, PackageOpen, Pencil, Save, Trash2, TrendingUp, X } from 'lucide-react'
import { apiClient } from '../../../shared/api/client'
import { useAuth } from '../../../app/providers/AuthProvider'
import { useTranslation } from '../../../shared/i18n'
import { ProductEnrichment } from '../components/ProductEnrichment'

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
  value: number
  price: number | string
  currency: string
  provider: string
  date: string
  shortDate: string
}

type YAxisDomain = {
  min: number
  max: number
}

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

function formatShortDate(value: string, locale: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }

  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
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

function formatNormalizedCurrency(value: number, locale: string, currency = 'EUR') {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(value)
}

function getNormalizedPrice(price: number, presentation: ProductPresentation | undefined) {
  const quantity = Number(presentation?.unit?.value)
  const factor = Number(presentation?.unit_measure?.normalization_factor)
  const normalizedUnit = presentation?.unit_measure?.normalized_unit

  if (!normalizedUnit || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(factor) || factor <= 0) {
    return null
  }

  return price / (quantity * factor)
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
  const [allPriceHistory, setPriceHistory] = useState<PriceHistoryItem[]>([])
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
        const [productResponse, historyResponse] = await Promise.all([
          apiClient.get(`/products/${id}`),
          apiClient.get(`/products/${id}/price_history`),
        ])

        const productPayload = productResponse.data as ProductDetail
        const historyPayload = historyResponse.data as PriceHistoryPayload

        setProduct(productPayload)
        setSelectedPresentation(null)
        setEditName(productPayload.name)
        setEditProviders(productPayload.providers_products ?? [])
        setPriceHistory(Array.isArray(historyPayload.price_history) ? historyPayload.price_history : [])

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
    () => selectedPresentation === null
      ? []
      : allPriceHistory.filter((entry) => entry.product_presentation_id === selectedPresentation),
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

  const latestPriceByProvider = useMemo(() => {
    const prices = new Map<string, PriceHistoryItem>()

    ;[...allPriceHistory]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .forEach((entry) => {
        const key = `${entry.providers_product_id}:${entry.product_presentation_id}`
        if (entry.providers_product_id !== null && !prices.has(key)) {
          prices.set(key, entry)
        }
      })

    return prices
  }, [allPriceHistory])

  const selectedPresentationDetails = product?.presentations.find((presentation) => presentation.id === selectedPresentation)
  const normalizedUnit = selectedPresentationDetails?.unit_measure?.normalized_unit ?? null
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
    const groupedEntries = new Map<string, { entry: PriceHistoryItem; numericPrice: number }>()

    const sortedHistory = [...priceHistory].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
    )

    sortedHistory.forEach((entry) => {
      const packagePrice = Number.parseFloat(String(entry.price))
      if (!Number.isFinite(packagePrice)) {
        return
      }

      const numericPrice = getNormalizedPrice(packagePrice, selectedPresentationDetails) ?? packagePrice
      const dayKey = new Date(entry.created_at).toISOString().slice(0, 10)
      const current = groupedEntries.get(dayKey)

      if (!current || numericPrice < current.numericPrice) {
        groupedEntries.set(dayKey, { entry, numericPrice })
      }
    })

    const sortedEntries = Array.from(groupedEntries.entries())
      .map(([dayKey, { entry, numericPrice }]) => ({
        dayKey,
        price: entry.price,
        currency: entry.currency ?? 'EUR',
        provider: entry.provider_name ?? 'Proveedor',
        date: formatDate(entry.created_at, locale),
        shortDate: formatShortDate(entry.created_at, locale),
        y: numericPrice,
      }))
      .sort((a, b) => new Date(a.dayKey).getTime() - new Date(b.dayKey).getTime())

    if (sortedEntries.length === 0) {
      return [] as ChartPoint[]
    }

    const domain = getYAxisDomain(sortedEntries.map((item) => item.y))
    const range = domain.max - domain.min || 1
    const step =
      sortedEntries.length > 1 ? (CHART_RIGHT - CHART_LEFT) / (sortedEntries.length - 1) : 0

    return sortedEntries.map((entry, index) => {
      const x = sortedEntries.length > 1 ? CHART_LEFT + index * step : (CHART_LEFT + CHART_RIGHT) / 2
      const normalized = (entry.y - domain.min) / range
      const y = CHART_BOTTOM - normalized * (CHART_BOTTOM - CHART_TOP)

      return {
        x,
        y,
        value: entry.y,
        price: entry.price,
        currency: entry.currency,
        provider: entry.provider,
        date: entry.date,
        shortDate: entry.shortDate,
      } satisfies ChartPoint
    })
  }, [locale, priceHistory, selectedPresentationDetails])

  const yDomain = useMemo(() => getYAxisDomain(chartPoints.map((point) => point.value)), [chartPoints])
  const valueRange = yDomain.max - yDomain.min || 1
  const yAxisTicks = Array.from({ length: 5 }, (_, index) => {
    const ratio = index / 4
    const value = yDomain.max - ratio * valueRange
    const y = CHART_TOP + ratio * (CHART_BOTTOM - CHART_TOP)
    const formattedValue = normalizedUnit
      ? formatNormalizedCurrency(value, locale, 'EUR')
      : formatCurrency(value, locale, 'EUR')
    const label = `${formattedValue}${normalizedUnit ? `/${normalizedUnit}` : ''}`

    return { label, y }
  })

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => navigate('/products')}
        className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-slate-900/70 px-3 py-2 text-sm text-slate-300 transition hover:bg-white/10"
      >
        <ArrowLeft className="h-4 w-4" />
        {t('products.detail.backToProducts')}
      </button>

      {loading ? (
        <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-10 text-center text-slate-300">{t('common.loading')}</div>
      ) : null}

      {error ? <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">{t(error)}</div> : null}

      {!loading && !error && product ? (
        <>
          <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-6 shadow-lg shadow-slate-950/30">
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
                      <button type="button" onClick={() => void saveProduct()} disabled={isSaving} className="inline-flex items-center gap-2 rounded-xl bg-cyan-500/90 px-3 py-2 text-sm font-medium text-slate-950 disabled:opacity-50"><Save className="h-4 w-4" />{isSaving ? t('admin.savingProduct') : t('admin.saveProduct')}</button>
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
              <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-5">
                <h3 className="text-lg font-semibold">{t('products.detail.productInfo')}</h3>
                <dl className="mt-4 space-y-3 text-sm text-slate-300">
                  <div className="flex justify-between gap-4 border-b border-white/10 pb-3">
                    <dt className="text-slate-400">{t('products.detail.name')}</dt>
                    <dd className="font-medium text-slate-100">{isEditing ? <input value={editName} onChange={(event) => setEditName(event.target.value)} className="rounded-lg border border-white/10 bg-slate-900 px-2 py-1 text-right text-slate-100 outline-none" /> : product.name}</dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-white/10 pb-3">
                    <dt className="text-slate-400">{t('products.detail.identifier')}</dt>
                    <dd className="font-medium text-slate-100">{String(product.id)}</dd>
                  </div>
                </dl>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-6 shadow-lg shadow-slate-950/30">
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
                  className="mt-2 block w-full rounded-lg border border-white/10 bg-slate-950 p-2 text-slate-100 sm:min-w-64"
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
                  const latestPrice = latestPriceByProvider.get(`${provider.id}:${provider.product_presentation_id}`)
                  const numericPrice = latestPrice ? Number.parseFloat(String(latestPrice.price)) : Number.NaN
                  const normalizedPrice = Number.isFinite(numericPrice) ? getNormalizedPrice(numericPrice, presentation) : null
                  const normalizedUnitForListing = presentation?.unit_measure?.normalized_unit
                  const isActive = !incident

                  return (
                    <article
                      key={providerKey}
                      className="grid gap-3 rounded-xl border border-white/10 bg-slate-950/50 p-4 md:grid-cols-[1.4fr_1fr_1fr_1.2fr_auto] md:items-center md:gap-4"
                    >
                      <div className="flex min-w-0 items-center justify-between gap-3 md:block">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-100">{providerName}</p>
                          {isEditing ? (
                            <input
                              aria-label={`${providerName} SSN`}
                              value={editProviders.find((item, itemIndex) => providerProductKey(item, itemIndex) === providerKey)?.ssn ?? ''}
                              onChange={(event) => setEditProviders((current) => current.map((item, itemIndex) => providerProductKey(item, itemIndex) === providerKey ? { ...item, ssn: event.target.value } : item))}
                              className="mt-1 w-full rounded-lg border border-white/10 bg-slate-900 px-2 py-1 text-sm text-slate-100 outline-none"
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

          <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-6">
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

          <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-6 shadow-lg shadow-slate-950/30">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-cyan-400" />
              <h3 className="text-xl font-semibold">{t('products.detail.priceHistory')}</h3>
            </div>

            {chartPoints.length > 0 ? (
              <div className="mt-6 rounded-2xl border border-white/10 bg-slate-950/60 p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/70 px-3 py-2 text-sm text-slate-300">
                  <div>
                    <span className="font-medium text-slate-100">{t('products.detail.dailyMinimum')}</span>
                    <p className="mt-1 text-xs text-slate-400">{t('products.detail.refreshCadence')}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-slate-100">{t('products.detail.lastUpdated')}: {lastFetchedAt ?? '—'}</p>
                    <p className="text-xs text-slate-400">{t('products.detail.refreshInfo')}</p>
                  </div>
                </div>

                <div className="relative">
                  <svg viewBox="0 0 620 220" preserveAspectRatio="none" className="h-64 w-full">
                    <line x1={CHART_LEFT} y1={CHART_BOTTOM} x2={CHART_RIGHT} y2={CHART_BOTTOM} stroke="rgba(148,163,184,0.35)" strokeWidth="1" />
                    <line x1={CHART_LEFT} y1={CHART_TOP} x2={CHART_LEFT} y2={CHART_BOTTOM} stroke="rgba(148,163,184,0.35)" strokeWidth="1" />

                    {yAxisTicks.map((tick, index) => (
                      <g key={`y-axis-tick-${index}`}>
                        <line x1={CHART_LEFT} y1={tick.y} x2={CHART_RIGHT} y2={tick.y} stroke="rgba(148,163,184,0.16)" strokeDasharray="4 4" />
                        <text x="38" y={tick.y + 4} fill="#94a3b8" fontSize="10" textAnchor="end">
                          {tick.label}
                        </text>
                      </g>
                    ))}

                    {chartPoints.map((point, index) => {
                      const nextPoint = chartPoints[index + 1]
                      if (!nextPoint) {
                        return null
                      }

                      return (
                        <line
                          key={`line-${point.date}-${point.provider}`}
                          x1={point.x}
                          y1={point.y}
                          x2={nextPoint.x}
                          y2={nextPoint.y}
                          stroke="#22d3ee"
                          strokeWidth="3"
                          strokeLinecap="round"
                        />
                      )
                    })}

                    {chartPoints.map((point) => (
                      <g key={`${point.date}-${point.provider}-${point.x}`}>
                        <circle
                          cx={point.x}
                          cy={point.y}
                          r="8"
                          fill="#f8fafc"
                          stroke="#22d3ee"
                          strokeWidth="3"
                          className="cursor-pointer"
                          onMouseEnter={() => setActivePoint(point)}
                          onMouseLeave={() => setActivePoint(null)}
                        />
                      </g>
                    ))}

                    {chartPoints.map((point) => (
                      <text
                        key={`x-label-${point.date}-${point.provider}`}
                        x={point.x}
                        y="214"
                        fill="#94a3b8"
                        fontSize="11"
                        textAnchor="middle"
                      >
                        {point.shortDate}
                      </text>
                    ))}
                  </svg>

                  {activePoint ? (
                    <div
                      className="pointer-events-none absolute z-10 max-w-56 rounded-lg border border-cyan-400/40 bg-slate-900/95 px-3 py-2 text-xs text-slate-100 shadow-xl"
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
                        {normalizedUnit
                          ? formatNormalizedCurrency(activePoint.value, locale, activePoint.currency || 'EUR')
                          : formatCurrency(activePoint.value, locale, activePoint.currency || 'EUR')}
                        {normalizedUnit ? `/${normalizedUnit}` : ''}
                      </p>
                      <p>{activePoint.provider}</p>
                      <p className="text-slate-400">{activePoint.date}</p>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : (
              <p className="mt-4 text-sm text-slate-400">
                {selectedPresentation === null
                  ? t('products.detail.selectPresentationHistory')
                  : t('products.detail.noHistory')}
              </p>
            )}
          </section>
        </>
      ) : null}
    </div>
  )
}
