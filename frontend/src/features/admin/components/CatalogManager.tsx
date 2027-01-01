import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ChevronLeft, ChevronRight, Folder, Pencil, Ruler, Search, Tag, Trash2, X } from 'lucide-react'
import { apiClient } from '../../../shared/api/client'
import { useTranslation } from '../../../shared/i18n'
import { catalogListParams, catalogResultRange, type CatalogPagination } from '../utils/catalogPagination'

type CatalogType = 'brands' | 'categories' | 'unit_measures'
type NormalizationDimension = '' | 'mass' | 'volume' | 'count'
type CatalogItem = {
  id: number
  name: string
  normalization_dimension?: Exclude<NormalizationDimension, ''> | null
  normalization_factor?: number | string | null
  normalized_unit?: string | null
}
type CatalogResponse = { items: CatalogItem[]; pagination: CatalogPagination }

const MIN_NORMALIZATION_FACTOR = 1e-12
const SEARCH_DEBOUNCE_MS = 300

export function CatalogManager({ catalog, title }: { catalog: CatalogType; title: string }) {
  const { t } = useTranslation()
  const Icon = catalog === 'brands' ? Tag : catalog === 'categories' ? Folder : Ruler
  const [items, setItems] = useState<CatalogItem[]>([])
  const [name, setName] = useState('')
  const [normalizationDimension, setNormalizationDimension] = useState<NormalizationDimension>('')
  const [normalizationFactor, setNormalizationFactor] = useState('')
  const [normalizedUnit, setNormalizedUnit] = useState('')
  const [editing, setEditing] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState<CatalogPagination | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  const load = useCallback(async (signal?: AbortSignal) => {
    const response = await apiClient.get<CatalogResponse>(`/${catalog}`, {
      params: catalogListParams(debouncedSearch, page),
      signal,
    })
    if (!Array.isArray(response.data?.items) || !response.data?.pagination) {
      throw new Error('Invalid catalog response')
    }
    setItems(response.data.items)
    setPagination(response.data.pagination)
    const lastPage = Math.max(1, response.data.pagination.total_pages)
    if (page > lastPage) setPage(lastPage)
  }, [catalog, debouncedSearch, page])

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setDebouncedSearch(search.trim())
      setPage(1)
    }, SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timeoutId)
  }, [search])

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    load(controller.signal).catch(() => {
      if (active) setError(t('products.enrichment.loadError'))
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => {
      active = false
      controller.abort()
    }
  }, [load, refreshKey, t])

  const change = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      setName('')
      setNormalizationDimension('')
      setNormalizationFactor('')
      setNormalizedUnit('')
      setEditing(null)
      setPage(1)
      setRefreshKey((key) => key + 1)
    } catch (error: unknown) {
      const response = typeof error === 'object' && error !== null && 'response' in error
        ? (error as { response?: { status?: number; data?: { error?: string; errors?: string[] } } }).response
        : undefined
      setError(response?.data?.error === 'in_use'
        ? t('products.enrichment.inUse')
        : response?.data?.error === 'duplicate_name'
          ? t('products.enrichment.duplicateName')
        : response?.data?.errors?.join(', ') || t('products.enrichment.saveError'))
    } finally {
      setBusy(false)
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (catalog === 'unit_measures') {
      const hasNormalization = normalizationDimension !== '' || normalizationFactor.trim() !== '' || normalizedUnit.trim() !== ''
      const factor = Number(normalizationFactor)

      if (normalizationFactor.trim() !== '' && (!Number.isFinite(factor) || factor < MIN_NORMALIZATION_FACTOR)) {
        setError(t('admin.normalizationFactorPositive'))
        return
      }

      if (hasNormalization && (!normalizationDimension || normalizationFactor.trim() === '' || normalizedUnit.trim() === '')) {
        setError(t('admin.normalizationConfigIncomplete'))
        return
      }
    }

    const payload = catalog === 'unit_measures'
      ? {
          name,
          normalization_dimension: normalizationDimension || null,
          normalization_factor: normalizationFactor || null,
          normalized_unit: normalizedUnit.trim() || null,
        }
      : { name }
    void change(() => editing === null
      ? apiClient.post(`/${catalog}`, payload)
      : apiClient.patch(`/${catalog}/${editing}`, payload))
  }

  const resultRange = pagination ? catalogResultRange(pagination) : { from: 0, to: 0 }

  return <section className="scoopy-panel scoopy-admin-catalog p-4 sm:p-5" aria-busy={busy || loading}>
    <header className="scoopy-admin-section-heading">
      <Icon aria-hidden="true" className="h-8 w-8 shrink-0 text-cyan-300" />
      <div>
        <h2 className="text-xl font-semibold">{title}</h2>
        {catalog === 'unit_measures' ? <p className="mt-1 text-sm text-slate-400">{t('admin.normalizationHint')}</p> : null}
      </div>
    </header>
    <form onSubmit={submit} className="mt-4">
      <div className={`scoopy-admin-catalog-form scoopy-admin-catalog-form-${catalog}`}>
        <input aria-label={title} required value={name} onChange={(event) => setName(event.target.value)} placeholder={t(`admin.addCatalogItem.${catalog}`)} className="scoopy-field min-w-0 px-3 py-2" />
        {catalog === 'unit_measures' ? (
          <>
            <label className="sr-only" htmlFor={`normalization-dimension-${catalog}`}>{t('admin.normalizationDimension')}</label>
            <select
              id={`normalization-dimension-${catalog}`}
              aria-label={t('admin.normalizationDimension')}
              value={normalizationDimension}
              onChange={(event) => setNormalizationDimension(event.target.value as NormalizationDimension)}
              className="scoopy-field px-3 py-2"
            >
              <option value="">{t('admin.normalizationDimension')}</option>
              <option value="mass">{t('admin.dimensions.mass')}</option>
              <option value="volume">{t('admin.dimensions.volume')}</option>
              <option value="count">{t('admin.dimensions.count')}</option>
            </select>
            <label className="sr-only" htmlFor={`normalization-factor-${catalog}`}>{t('admin.normalizationFactor')}</label>
            <input
              id={`normalization-factor-${catalog}`}
              aria-label={t('admin.normalizationFactor')}
              type="number"
              min="0.000000000001"
              step="any"
              value={normalizationFactor}
              onChange={(event) => setNormalizationFactor(event.target.value)}
              placeholder={t('admin.normalizationFactor')}
              className="scoopy-field min-w-52 px-3 py-2"
            />
            <label className="sr-only" htmlFor={`normalized-unit-${catalog}`}>{t('admin.normalizedUnit')}</label>
            <input
              id={`normalized-unit-${catalog}`}
              aria-label={t('admin.normalizedUnit')}
              value={normalizedUnit}
              onChange={(event) => setNormalizedUnit(event.target.value)}
              placeholder={t('admin.normalizedUnit')}
              className="scoopy-field min-w-40 px-3 py-2"
            />
          </>
        ) : null}
        <button disabled={busy} className="scoopy-primary-button min-h-11 px-4 text-sm">{t('products.enrichment.save')}</button>
        {editing !== null ? <button type="button" onClick={() => {
          setEditing(null)
          setName('')
          setNormalizationDimension('')
          setNormalizationFactor('')
          setNormalizedUnit('')
        }} className="scoopy-secondary-button px-3 py-2 text-sm">{t('admin.cancel')}</button> : null}
      </div>
    </form>
    {error ? <p role="alert" className="mt-3 text-rose-300">{error}</p> : null}
    <div className="scoopy-admin-catalog-toolbar mt-4">
      <label className="scoopy-admin-catalog-search">
        <Search aria-hidden="true" className="h-4 w-4 shrink-0 text-cyan-300" />
        <span className="sr-only">{t('admin.searchCatalog')}</span>
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('admin.searchCatalog')} />
        {search ? <button type="button" onClick={() => setSearch('')} aria-label={t('admin.clearCatalogSearch')}><X aria-hidden="true" className="h-4 w-4" /></button> : null}
      </label>
      {pagination ? <span className="text-xs text-slate-400">{t('admin.catalogResultCount', { from: resultRange.from, to: resultRange.to, count: pagination.total_count })}</span> : null}
    </div>
    <ul className="scoopy-admin-catalog-list mt-3" aria-live="polite">
      {items.map((item) => <li key={item.id} className="scoopy-admin-catalog-row">
        <span className="min-w-0 flex-1">
          <span className="block">{item.name}</span>
          {catalog === 'unit_measures' ? (
            <span className="mt-1 block text-xs text-slate-400">
              {item.normalized_unit && item.normalization_factor != null && item.normalization_dimension
                ? `${t(`admin.dimensions.${item.normalization_dimension}`)} · ${t('admin.normalizationMapping', { measure: item.name, factor: item.normalization_factor, unit: item.normalized_unit })}`
                : t('admin.noNormalization')}
            </span>
          ) : null}
        </span>
        <span className="scoopy-admin-catalog-actions">
          <button type="button" disabled={busy} onClick={() => {
            setEditing(item.id)
            setName(item.name)
            setNormalizationDimension(item.normalization_dimension ?? '')
            setNormalizationFactor(item.normalization_factor == null ? '' : String(item.normalization_factor))
            setNormalizedUnit(item.normalized_unit ?? '')
          }} className="scoopy-secondary-button px-3 py-1.5 text-xs"><Pencil aria-hidden="true" className="h-3.5 w-3.5" />{t('admin.editProduct')}</button>
          <button type="button" disabled={busy} onClick={() => {
            if (window.confirm(t('admin.catalogDeleteConfirm'))) void change(() => apiClient.delete(`/${catalog}/${item.id}`))
          }} className="scoopy-secondary-button px-3 py-1.5 text-xs"><Trash2 aria-hidden="true" className="h-3.5 w-3.5" />{t('products.enrichment.delete')}</button>
        </span>
      </li>)}
    </ul>
    {!loading && !error && items.length === 0 ? <p className="py-5 text-center text-sm text-slate-400">{debouncedSearch ? t('admin.catalogNoSearchResults') : t('admin.catalogEmpty')}</p> : null}
    {pagination && pagination.total_pages > 1 ? <nav className="scoopy-admin-catalog-pagination" aria-label={t('admin.catalogPagination')}>
      <button type="button" className="scoopy-secondary-button" aria-label={t('admin.previousCatalogPage')} disabled={page <= 1 || loading} onClick={() => setPage((current) => Math.max(1, current - 1))}><ChevronLeft aria-hidden="true" className="h-4 w-4" /></button>
      <span>{t('admin.catalogPageLabel', { page: pagination.page, total: pagination.total_pages })}</span>
      <button type="button" className="scoopy-secondary-button" aria-label={t('admin.nextCatalogPage')} disabled={page >= pagination.total_pages || loading} onClick={() => setPage((current) => Math.min(pagination.total_pages, current + 1))}><ChevronRight aria-hidden="true" className="h-4 w-4" /></button>
    </nav> : null}
  </section>
}
