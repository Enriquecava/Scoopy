import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ArrowDown, ArrowRight, Heart, Layers3, LoaderCircle, Package, Search, Tag } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { apiClient } from '../../../shared/api/client'
import { useTranslation } from '../../../shared/i18n'
import { AddProductButton } from '../../products/components/AddProductButton'
import { categoryIcon } from '../../products/utils/categoryIcon'

type Category = {
  id: number
  name: string
  product_count: number
}

type Brand = {
  id: number
  name: string
}

type ProductCountResponse = {
  pagination: {
    total_count: number
  }
}

type RecentPriceDrop = {
  product_id: string
  product_name: string
  brand_name: string | null
  category_name: string | null
  provider_name: string
  previous_price: number
  current_price: number
  currency: string
  changed_at: string
  drop_percent: number
}

type RecentPriceDropsResponse = {
  price_drops: RecentPriceDrop[]
}

function formatCurrency(value: number, currency: string, locale: string) {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(value)
}

export function HomePage() {
  const navigate = useNavigate()
  const { locale, t } = useTranslation()
  const [searchTerm, setSearchTerm] = useState('')
  const [brands, setBrands] = useState<Brand[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [productCount, setProductCount] = useState<number | null>(null)
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogError, setCatalogError] = useState(false)
  const [priceDrops, setPriceDrops] = useState<RecentPriceDrop[]>([])
  const [priceDropsLoading, setPriceDropsLoading] = useState(true)
  const [priceDropsError, setPriceDropsError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setCatalogLoading(true)
    setCatalogError(false)

    Promise.all([
      apiClient.get<ProductCountResponse>('/products', { params: { page: 1, per_page: 1 } }),
      apiClient.get<Brand[]>('/brands'),
      apiClient.get<Category[]>('/categories'),
    ])
      .then(([productsResponse, brandsResponse, categoriesResponse]) => {
        const totalCount = productsResponse.data?.pagination?.total_count
        if (
          typeof totalCount !== 'number' ||
          !Number.isInteger(totalCount) ||
          !Array.isArray(brandsResponse.data) ||
          !Array.isArray(categoriesResponse.data)
        ) {
          throw new Error('Invalid dashboard catalog response')
        }

        if (!active) return
        setProductCount(totalCount)
        setBrands(brandsResponse.data)
        setCategories(categoriesResponse.data)
      })
      .catch(() => {
        if (active) setCatalogError(true)
      })
      .finally(() => {
        if (active) setCatalogLoading(false)
      })

    setPriceDropsLoading(true)
    setPriceDropsError(false)
    apiClient.get<RecentPriceDropsResponse>('/dashboard/recent_price_drops')
      .then(({ data }) => {
        if (!Array.isArray(data?.price_drops)) throw new Error('Invalid price drop response')
        if (active) setPriceDrops(data.price_drops)
      })
      .catch(() => {
        if (!active) return
        setPriceDrops([])
        setPriceDropsError(true)
      })
      .finally(() => {
        if (active) setPriceDropsLoading(false)
      })

    return () => {
      active = false
    }
  }, [reloadKey])

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const filter = searchTerm.trim()
    const params = new URLSearchParams()
    if (filter) params.set('filter', filter)
    const query = params.toString()
    navigate(query ? `/products?${query}` : '/products')
  }

  const handleProductCreated = () => setReloadKey((current) => current + 1)

  return (
    <div className="space-y-6">
      <section aria-labelledby="home-title">
        <h1 id="home-title" className="scoopy-page-title">{t('home.title')}</h1>
        <form onSubmit={handleSearch} className="mt-5 flex flex-col gap-3 xl:flex-row">
          <label htmlFor="home-search" className="sr-only">{t('home.searchPlaceholder')}</label>
          <div className="scoopy-home-search flex min-w-0 flex-1 items-center gap-3 px-4">
            <Search aria-hidden="true" className="h-5 w-5 shrink-0 text-cyan-300" />
            <input
              id="home-search"
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder={t('home.searchPlaceholder')}
              className="min-w-0 flex-1 bg-transparent py-3 text-sm text-white outline-none placeholder:text-slate-400 sm:text-base"
            />
          </div>
          <button type="submit" className="scoopy-primary-button min-h-12 px-6">
            <Search aria-hidden="true" className="h-5 w-5" />
            {t('home.searchButton')}
          </button>
          <AddProductButton onProductCreated={handleProductCreated} />
        </form>
      </section>

      {catalogError ? (
        <div role="alert" className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
          {t('home.catalogLoadError')}
          <button type="button" onClick={() => setReloadKey((current) => current + 1)} className="ml-3 font-semibold underline">
            {t('home.retry')}
          </button>
        </div>
      ) : null}

      <section aria-label={t('home.title')} className="grid gap-3 sm:grid-cols-3">
        <SummaryCard to="/products?view=all" icon={Package} label={t('home.products')} value={catalogError ? null : productCount} loading={catalogLoading} />
        <SummaryCard to="/products?view=brands" icon={Tag} label={t('home.brands')} value={catalogError ? null : brands.length} loading={catalogLoading} />
        <SummaryCard to="/products?view=categories" icon={Layers3} label={t('home.categories')} value={catalogError ? null : categories.length} loading={catalogLoading} />
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <section aria-labelledby="recent-price-drops-title" className="scoopy-panel min-w-0 p-4 sm:p-5">
          <h2 id="recent-price-drops-title" className="text-xl font-semibold tracking-tight sm:text-2xl">
            {t('home.recentPriceDrops')}
          </h2>
          {priceDropsLoading ? (
            <div className="flex min-h-44 items-center justify-center gap-3 text-sm text-slate-300">
              <LoaderCircle className="h-5 w-5 animate-spin text-cyan-300" />
              {t('common.loading')}
            </div>
          ) : priceDropsError ? (
            <div role="alert" className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
              {t('home.recentPriceDropsLoadError')}
              <button type="button" onClick={() => setReloadKey((current) => current + 1)} className="ml-3 font-semibold underline">
                {t('home.retry')}
              </button>
            </div>
          ) : priceDrops.length > 0 ? (
            <div className="mt-3 divide-y divide-white/10">
              {priceDrops.map((drop) => {
                const Icon = categoryIcon(drop.category_name ?? '')
                const percentage = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(drop.drop_percent)
                const brandCategory = [drop.brand_name, drop.category_name].filter(Boolean).join(' · ')

                return (
                  <button
                    key={drop.product_id}
                    type="button"
                    onClick={() => navigate(`/products/${drop.product_id}`)}
                    className="scoopy-home-price-row w-full text-left"
                  >
                    <span className="scoopy-home-product-image" aria-hidden="true">
                      <Icon className="h-7 w-7 text-cyan-200" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-slate-100">{drop.product_name}</span>
                      <span className="mt-1 block truncate text-xs text-slate-400">{brandCategory || drop.provider_name}</span>
                    </span>
                    <span className="scoopy-home-price-values">
                      <span>
                        <span className="block text-[11px] text-slate-400">{t('home.previousPrice')}</span>
                        <span className="text-sm text-slate-300">{formatCurrency(drop.previous_price, drop.currency, locale)}</span>
                      </span>
                      <span>
                        <span className="block text-[11px] text-slate-400">{t('home.currentPrice')}</span>
                        <span className="text-sm font-bold text-white">{formatCurrency(drop.current_price, drop.currency, locale)}</span>
                      </span>
                    </span>
                    <span className="scoopy-home-drop-badge">
                      <ArrowDown aria-hidden="true" className="h-4 w-4" />
                      −{percentage}%
                    </span>
                  </button>
                )
              })}
            </div>
          ) : (
            <p className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] p-5 text-sm text-slate-400">
              {t('home.recentPriceDropsEmpty')}
            </p>
          )}
        </section>

        <section aria-labelledby="explore-categories-title" className="scoopy-panel p-4 sm:p-5">
          <h2 id="explore-categories-title" className="text-xl font-semibold tracking-tight sm:text-2xl">
            {t('home.exploreCategories')}
          </h2>
          {catalogLoading ? (
            <div className="flex min-h-44 items-center justify-center gap-3 text-sm text-slate-300">
              <LoaderCircle className="h-5 w-5 animate-spin text-cyan-300" />
              {t('common.loading')}
            </div>
          ) : categories.length > 0 ? (
            <div className="mt-3 space-y-2">
              {categories.map((category) => {
                const Icon = categoryIcon(category.name)
                return (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => navigate(`/products?category_id=${category.id}`)}
                    className="scoopy-home-category-link"
                  >
                    <Icon aria-hidden="true" className="h-6 w-6 shrink-0 text-cyan-300" />
                    <span className="min-w-0 flex-1 truncate font-semibold">{category.name}</span>
                    <ArrowRight aria-hidden="true" className="h-5 w-5 shrink-0" />
                  </button>
                )
              })}
            </div>
          ) : (
            <p className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] p-5 text-sm text-slate-400">
              {t('home.categoriesEmpty')}
            </p>
          )}
        </section>
      </div>

      <section aria-labelledby="recently-followed-title">
        <h2 id="recently-followed-title" className="text-xl font-semibold tracking-tight sm:text-2xl">
          {t('home.recentlyFollowed')}
        </h2>
        <div className="scoopy-panel mt-3 flex min-h-36 flex-col items-center justify-center px-5 py-7 text-center">
          <Heart aria-hidden="true" className="h-6 w-6 text-slate-500" />
          <p className="mt-3 max-w-md text-sm text-slate-400">{t('home.followedEmpty')}</p>
        </div>
      </section>
    </div>
  )
}

function SummaryCard({
  to,
  icon: Icon,
  label,
  value,
  loading,
}: {
  to: string
  icon: LucideIcon
  label: string
  value: number | null
  loading: boolean
}) {
  return (
    <Link to={to} className="scoopy-home-summary-card" aria-busy={loading}>
      <Icon aria-hidden="true" className="h-10 w-10 shrink-0 text-cyan-200" />
      <div className="min-w-0">
        <h2 className="font-semibold">{label}</h2>
        {loading ? (
          <span aria-hidden="true" className="mt-1 block h-8 w-16 animate-pulse rounded bg-white/10" />
        ) : (
          <p className="text-3xl font-bold tracking-tight">{value ?? '—'}</p>
        )}
      </div>
    </Link>
  )
}
