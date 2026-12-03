import { useEffect, useState, type FormEvent } from 'react'
import { apiClient } from '../../../shared/api/client'
import { useTranslation } from '../../../shared/i18n'

type CatalogType = 'brands' | 'categories' | 'unit_measures'
type NormalizationDimension = '' | 'mass' | 'volume' | 'count'
type CatalogItem = {
  id: number
  name: string
  normalization_dimension?: Exclude<NormalizationDimension, ''> | null
  normalization_factor?: number | string | null
  normalized_unit?: string | null
}

const MIN_NORMALIZATION_FACTOR = 1e-12

export function CatalogManager({ catalog, title }: { catalog: CatalogType; title: string }) {
  const { t } = useTranslation()
  const [items, setItems] = useState<CatalogItem[]>([])
  const [name, setName] = useState('')
  const [normalizationDimension, setNormalizationDimension] = useState<NormalizationDimension>('')
  const [normalizationFactor, setNormalizationFactor] = useState('')
  const [normalizedUnit, setNormalizedUnit] = useState('')
  const [editing, setEditing] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    try {
      const response = await apiClient.get(`/${catalog}`)
      setItems(response.data)
    } catch {
      setError(t('products.enrichment.loadError'))
    }
  }

  useEffect(() => {
    let active = true
    apiClient.get(`/${catalog}`).then((response) => {
      if (active) setItems(response.data)
    }).catch(() => {
      if (active) setError(t('products.enrichment.loadError'))
    })
    return () => { active = false }
  }, [catalog, t])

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
      await load()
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

  return <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-6">
    <h3 className="text-xl font-semibold">{title}</h3>
    {catalog === 'unit_measures' ? <p className="mt-2 text-sm text-slate-400">{t('admin.normalizationHint')}</p> : null}
    <form onSubmit={submit} className="mt-4 space-y-3">
      <div className="flex flex-wrap gap-2">
        <input aria-label={title} required value={name} onChange={(event) => setName(event.target.value)} className="min-w-52 rounded-lg border border-white/10 bg-slate-950 px-3 py-2" />
        {catalog === 'unit_measures' ? (
          <>
            <label className="sr-only" htmlFor={`normalization-dimension-${catalog}`}>{t('admin.normalizationDimension')}</label>
            <select
              id={`normalization-dimension-${catalog}`}
              aria-label={t('admin.normalizationDimension')}
              value={normalizationDimension}
              onChange={(event) => setNormalizationDimension(event.target.value as NormalizationDimension)}
              className="rounded-lg border border-white/10 bg-slate-950 px-3 py-2"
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
              className="min-w-52 rounded-lg border border-white/10 bg-slate-950 px-3 py-2"
            />
            <label className="sr-only" htmlFor={`normalized-unit-${catalog}`}>{t('admin.normalizedUnit')}</label>
            <input
              id={`normalized-unit-${catalog}`}
              aria-label={t('admin.normalizedUnit')}
              value={normalizedUnit}
              onChange={(event) => setNormalizedUnit(event.target.value)}
              placeholder={t('admin.normalizedUnit')}
              className="min-w-40 rounded-lg border border-white/10 bg-slate-950 px-3 py-2"
            />
          </>
        ) : null}
        <button disabled={busy} className="rounded-lg bg-cyan-500 px-3 py-2 text-slate-950">{t('products.enrichment.save')}</button>
        {editing !== null ? <button type="button" onClick={() => {
          setEditing(null)
          setName('')
          setNormalizationDimension('')
          setNormalizationFactor('')
          setNormalizedUnit('')
        }} className="rounded-lg border border-white/10 px-3 py-2">{t('admin.cancel')}</button> : null}
      </div>
    </form>
    {error ? <p role="alert" className="mt-3 text-rose-300">{error}</p> : null}
    <ul className="mt-4 space-y-2">
      {items.map((item) => <li key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-slate-950/40 p-3">
        <span>
          <span className="block">{item.name}</span>
          {catalog === 'unit_measures' ? (
            <span className="mt-1 block text-xs text-slate-400">
              {item.normalized_unit && item.normalization_factor != null && item.normalization_dimension
                ? `${t(`admin.dimensions.${item.normalization_dimension}`)} · ${t('admin.normalizationMapping', { measure: item.name, factor: item.normalization_factor, unit: item.normalized_unit })}`
                : t('admin.noNormalization')}
            </span>
          ) : null}
        </span>
        <span className="flex gap-2">
          <button type="button" disabled={busy} onClick={() => {
            setEditing(item.id)
            setName(item.name)
            setNormalizationDimension(item.normalization_dimension ?? '')
            setNormalizationFactor(item.normalization_factor == null ? '' : String(item.normalization_factor))
            setNormalizedUnit(item.normalized_unit ?? '')
          }} className="rounded-lg border border-white/10 px-2 py-1">{t('admin.editProduct')}</button>
          <button type="button" disabled={busy} onClick={() => {
            if (window.confirm(t('admin.catalogDeleteConfirm'))) void change(() => apiClient.delete(`/${catalog}/${item.id}`))
          }} className="rounded-lg border border-white/10 px-2 py-1">{t('products.enrichment.delete')}</button>
        </span>
      </li>)}
    </ul>
  </section>
}
