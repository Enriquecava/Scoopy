import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Droplets,
  LoaderCircle,
  PackageOpen,
  Search,
  Sparkles,
} from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { apiClient } from '../../../shared/api/client'
import { useAuth } from '../../../app/providers/AuthProvider'
import { useTranslation } from '../../../shared/i18n'
import { AddProductButton } from '../components/AddProductButton'
import { ProductIdentifierLookup } from '../components/ProductIdentifierLookup'
import { categoryIcon } from '../utils/categoryIcon'

const PAGE_SIZE = 12
const SEARCH_DEBOUNCE_MS = 350

type Category = {
  id: number
  name: string
  product_count: number
}

type Brand = {
  id: number
  name: string
}

type Product = {
  id: string | number
  name: string
  brand?: { name: string } | null
  category?: { name: string } | null
}

type Pagination = {
  page: number
  per_page: number
  total_count: number
  total_pages: number
}

type ProductsResponse = {
  products: Product[]
  pagination: Pagination
}

type CatalogView = 'default' | 'all' | 'brands' | 'categories'

export function ProductsPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { isAuthenticated } = useAuth()
  const { t } = useTranslation()
  const [catalogView, setCatalogView] = useState<CatalogView>(() => {
    const view = searchParams.get('view')
    return view === 'all' || view === 'brands' || view === 'categories' ? view : 'default'
  })
  const [categories, setCategories] = useState<Category[]>([])
  const [brands, setBrands] = useState<Brand[]>([])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [catalogReloadKey, setCatalogReloadKey] = useState(0)
  const [products, setProducts] = useState<Product[]>([])
  const [pagination, setPagination] = useState<Pagination | null>(null)
  const [resultsLoading, setResultsLoading] = useState(false)
  const [resultsError, setResultsError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState(() => searchParams.get('filter') ?? '')
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('')
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(() => {
    const categoryId = Number(searchParams.get('category_id'))
    return Number.isInteger(categoryId) && categoryId > 0 ? categoryId : null
  })
  const [selectedBrandId, setSelectedBrandId] = useState<number | null>(null)
  const [showAllProducts, setShowAllProducts] = useState(() => searchParams.get('view') === 'all')
  const [page, setPage] = useState(1)

  const selectedCategory = useMemo(
    () => categories.find((category) => category.id === selectedCategoryId) ?? null,
    [categories, selectedCategoryId],
  )
  const selectedBrand = useMemo(
    () => brands.find((brand) => brand.id === selectedBrandId) ?? null,
    [brands, selectedBrandId],
  )
  const showResults = Boolean(
    showAllProducts || selectedCategoryId || selectedBrandId || debouncedSearchTerm,
  )
  const isCatalogPickerView = catalogView === 'brands' || catalogView === 'categories'
  const isTyping = searchTerm.trim() !== debouncedSearchTerm

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setDebouncedSearchTerm(searchTerm.trim())
      setPage(1)
    }, SEARCH_DEBOUNCE_MS)

    return () => window.clearTimeout(timeoutId)
  }, [searchTerm])

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login', { replace: true })
      return
    }

    let active = true

    Promise.all([apiClient.get('/categories'), apiClient.get('/brands')])
      .then(([categoriesResponse, brandsResponse]) => {
        if (!Array.isArray(categoriesResponse.data) || !Array.isArray(brandsResponse.data)) {
          throw new Error('Invalid catalog response')
        }

        if (!active) return
        setCategories(categoriesResponse.data as Category[])
        setBrands(brandsResponse.data as Brand[])
      })
      .catch(() => {
        if (active) setCatalogError('products.search.loadError')
      })
      .finally(() => {
        if (active) setCatalogLoading(false)
      })

    return () => {
      active = false
    }
  }, [catalogReloadKey, isAuthenticated, navigate])

  useEffect(() => {
    if (!isAuthenticated || !showResults) {
      return
    }

    let active = true
    const params: Record<string, string | number> = {
      page,
      per_page: PAGE_SIZE,
    }
    if (selectedCategoryId !== null) params.category_id = selectedCategoryId
    if (selectedBrandId !== null) params.brand_id = selectedBrandId
    if (debouncedSearchTerm) params.filter = debouncedSearchTerm

    const requestTimeoutId = window.setTimeout(() => {
      setResultsLoading(true)
      setResultsError(null)
      void apiClient.get<ProductsResponse>('/products', { params })
        .then((response) => {
          const payload = response.data
          if (!Array.isArray(payload?.products) || !payload?.pagination) {
            throw new Error('Invalid products response')
          }
          if (!active) return
          setProducts(payload.products)
          setPagination(payload.pagination)
        })
        .catch(() => {
          if (!active) return
          setProducts([])
          setPagination(null)
          setResultsError('products.search.error')
        })
        .finally(() => {
          if (active) setResultsLoading(false)
        })
    }, 0)

    return () => {
      active = false
      window.clearTimeout(requestTimeoutId)
    }
  }, [debouncedSearchTerm, isAuthenticated, page, selectedBrandId, selectedCategoryId, showResults])

  const openAllProducts = () => {
    setCatalogView('all')
    navigate('/products?view=all', { replace: true })
    setSelectedCategoryId(null)
    setSelectedBrandId(null)
    setSearchTerm('')
    setDebouncedSearchTerm('')
    setPage(1)
    setShowAllProducts(true)
  }

  const clearFilters = () => {
    setCatalogView('default')
    navigate('/products', { replace: true })
    setSelectedCategoryId(null)
    setSelectedBrandId(null)
    setSearchTerm('')
    setDebouncedSearchTerm('')
    setPage(1)
    setShowAllProducts(false)
  }

  const handleProductCreated = () => {
    setCatalogReloadKey((value) => value + 1)
    setCatalogLoading(true)
    setCatalogError(null)
    setSelectedCategoryId(null)
    setSelectedBrandId(null)
    setSearchTerm('')
    setDebouncedSearchTerm('')
    setPage(1)
    setShowAllProducts(true)
  }

  const resultTitle = selectedCategory?.name ?? selectedBrand?.name ?? debouncedSearchTerm ?? t('products.search.resultsTitle')
  const resultStart = pagination && pagination.total_count > 0
    ? (pagination.page - 1) * pagination.per_page + 1
    : 0
  const resultEnd = pagination
    ? Math.min(pagination.page * pagination.per_page, pagination.total_count)
    : 0

  return (
    <div className="space-y-8">
      {isCatalogPickerView ? (
        <h1 className="scoopy-page-title">
          {catalogView === 'brands' ? t('products.mosaic.brandsTitle') : t('products.mosaic.categoriesTitle')}
        </h1>
      ) : (
        <>
          <section className="scoopy-mosaic-hero">
            <div className="relative z-10 max-w-3xl">
              <p className="scoopy-eyebrow">{t('products.mosaic.eyebrow')}</p>
              <h1 className="scoopy-page-title mt-3">{t('products.mosaic.heading')}</h1>
              <p className="mt-3 max-w-xl text-sm text-slate-300 sm:text-base">
                {t('products.mosaic.description')}
              </p>
              <label htmlFor="products-search" className="sr-only">
                {t('products.search.label')}
              </label>
              <div className="scoopy-hero-search mt-6">
                {isTyping && searchTerm.trim() ? (
                  <LoaderCircle className="h-5 w-5 animate-spin text-cyan-300" />
                ) : (
                  <Search className="h-5 w-5 text-cyan-300" />
                )}
                <input
                  id="products-search"
                  type="search"
                  value={searchTerm}
                  onChange={(event) => {
                    setSearchTerm(event.target.value)
                    setShowAllProducts(false)
                  }}
                  placeholder={t('products.search.placeholder')}
                  className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-slate-400"
                />
                {searchTerm ? (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className="text-xs font-semibold text-cyan-200 hover:text-white"
                  >
                    {t('products.search.clearFilters')}
                  </button>
                ) : null}
              </div>
            </div>
            <div className="scoopy-hero-art hidden lg:block" aria-hidden="true">
              <div className="scoopy-hero-orbit scoopy-hero-orbit-one"><PackageOpen /></div>
              <div className="scoopy-hero-orbit scoopy-hero-orbit-two"><Sparkles /></div>
              <div className="scoopy-hero-orbit scoopy-hero-orbit-three"><Droplets /></div>
            </div>
            <div className="scoopy-add-product-position absolute right-6 top-6 z-10">
              <AddProductButton onProductCreated={handleProductCreated} />
            </div>
          </section>

          <ProductIdentifierLookup />
        </>
      )}

      {catalogError ? (
        <div role="alert" className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
          {t(catalogError)}
        </div>
      ) : null}

      {!showResults ? (
        <>
          {catalogView !== 'brands' ? (
            <section
              aria-labelledby={catalogView === 'categories' ? undefined : 'categories-heading'}
              aria-label={catalogView === 'categories' ? t('products.mosaic.categoriesTitle') : undefined}
            >
            {catalogView !== 'categories' ? (
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 id="categories-heading" className="text-xl font-semibold tracking-tight">
                    {t('products.mosaic.categoriesTitle')}
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">{t('products.mosaic.categoriesDescription')}</p>
                </div>
                <button
                  type="button"
                  onClick={openAllProducts}
                  className="scoopy-secondary-button inline-flex items-center gap-2 px-3 py-2 text-sm"
                >
                  {t('products.mosaic.allProducts')}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ) : null}

            {catalogLoading ? (
              <div className="scoopy-panel flex items-center justify-center gap-3 p-10 text-sm text-slate-300">
                <LoaderCircle className="h-5 w-5 animate-spin text-cyan-300" />
                {t('common.loading')}
              </div>
            ) : categories.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {categories.map((category, index) => {
                  const Icon = categoryIcon(category.name)
                  const countLabel = category.product_count === 1
                    ? t('products.mosaic.categoryProductCountOne')
                    : t('products.mosaic.categoryProductCount', { count: category.product_count })

                  return (
                    <button
                      key={category.id}
                      type="button"
                      onClick={() => {
                        setSelectedCategoryId(category.id)
                        setSelectedBrandId(null)
                        setShowAllProducts(false)
                        setPage(1)
                      }}
                      className={`scoopy-category-tile scoopy-category-tone-${index % 5}`}
                    >
                      <span className="relative z-10 flex items-start justify-between">
                        <span className="grid h-11 w-11 place-items-center rounded-xl border border-white/15 bg-black/10 text-cyan-50">
                          <Icon className="h-6 w-6" />
                        </span>
                        <ArrowRight className="h-4 w-4 text-white/70" />
                      </span>
                      <span className="relative z-10">
                        <span className="block text-base font-semibold">{category.name}</span>
                        <span className="mt-1 block text-xs text-white/65">{countLabel}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            ) : (
              <div className="scoopy-panel p-8 text-center text-sm text-slate-400">
                {t('products.mosaic.categoryEmpty')}
              </div>
            )}
            </section>
          ) : null}

          {catalogView !== 'categories' && (brands.length > 0 || catalogView === 'brands') ? (
            <section
              aria-labelledby={catalogView === 'brands' ? undefined : 'brands-heading'}
              aria-label={catalogView === 'brands' ? t('products.mosaic.brandsTitle') : undefined}
              className="scoopy-brand-section"
            >
              {catalogView !== 'brands' ? (
                <div className="mb-4">
                  <h2 id="brands-heading" className="text-xl font-semibold tracking-tight">
                    {t('products.mosaic.brandsTitle')}
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">{t('products.mosaic.brandsDescription')}</p>
                </div>
              ) : null}
              {brands.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                {(catalogView === 'brands' ? brands : brands.slice(0, 8)).map((brand) => (
                  <button
                    key={brand.id}
                    type="button"
                    onClick={() => {
                      setSelectedBrandId(brand.id)
                      setSelectedCategoryId(null)
                      setShowAllProducts(false)
                      setPage(1)
                    }}
                    className="scoopy-brand-chip"
                  >
                    {brand.name}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ))}
                {catalogView === 'default' && brands.length > 8 ? (
                  <button type="button" onClick={openAllProducts} className="scoopy-brand-chip scoopy-brand-chip-muted">
                    {t('products.search.allBrands')}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ) : null}
                </div>
              ) : (
                <div className="scoopy-panel p-8 text-center text-sm text-slate-400">
                  {t('products.mosaic.brandEmpty')}
                </div>
              )}
            </section>
          ) : null}
        </>
      ) : (
        <section aria-labelledby="results-heading" className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <button
                type="button"
                onClick={clearFilters}
                className="mb-4 inline-flex items-center gap-2 text-sm text-slate-400 transition hover:text-cyan-200"
              >
                <ArrowLeft className="h-4 w-4" />
                {t('products.mosaic.allCategories')}
              </button>
              <p className="scoopy-eyebrow">{t('products.sectionTitle')}</p>
              <h2 id="results-heading" className="mt-2 text-2xl font-semibold tracking-tight">
                {resultTitle}
              </h2>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs text-slate-400">
                {t('products.search.categoryFilter')}
                <select
                  value={selectedCategoryId ?? ''}
                  onChange={(event) => {
                    setSelectedCategoryId(event.target.value ? Number(event.target.value) : null)
                    setShowAllProducts(true)
                    setPage(1)
                  }}
                  className="scoopy-field mt-1 block min-w-44 px-3 py-2 text-sm"
                >
                  <option value="">{t('products.mosaic.allCategories')}</option>
                  {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
              </label>
              <label className="text-xs text-slate-400">
                {t('products.search.brandFilter')}
                <select
                  value={selectedBrandId ?? ''}
                  onChange={(event) => {
                    setSelectedBrandId(event.target.value ? Number(event.target.value) : null)
                    setShowAllProducts(true)
                    setPage(1)
                  }}
                  className="scoopy-field mt-1 block min-w-44 px-3 py-2 text-sm"
                >
                  <option value="">{t('products.search.allBrands')}</option>
                  {brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
                </select>
              </label>
            </div>
          </div>

          {pagination ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3 text-xs text-slate-400">
              <span>
                {t('products.search.resultCount', {
                  from: resultStart,
                  to: resultEnd,
                  count: pagination.total_count,
                })}
              </span>
              <span>{t('products.search.sortLabel')}</span>
            </div>
          ) : null}

          {resultsLoading ? (
            <div className="scoopy-panel flex items-center justify-center gap-3 p-10 text-sm text-slate-300">
              <LoaderCircle className="h-5 w-5 animate-spin text-cyan-300" />
              {t('products.search.loading')}
            </div>
          ) : resultsError ? (
            <div role="alert" className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
              {t(resultsError)}
            </div>
          ) : products.length > 0 ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {products.map((product) => {
                  const Icon = categoryIcon(product.category?.name ?? '')
                  return (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => navigate(`/products/${product.id}`)}
                      className="scoopy-product-card text-left"
                    >
                      <span className="scoopy-product-art">
                        <Icon className="h-8 w-8" />
                      </span>
                      <span className="mt-4 block truncate font-semibold text-slate-100">{product.name}</span>
                      <span className="mt-1 block truncate text-xs text-slate-400">
                        {[product.brand?.name, product.category?.name].filter(Boolean).join(' · ') || t('products.detail.productLabel')}
                      </span>
                    </button>
                  )
                })}
              </div>

              {pagination && pagination.total_pages > 1 ? (
                <nav aria-label={t('products.search.resultsTitle')} className="flex items-center justify-center gap-4 pt-2">
                  <button
                    type="button"
                    aria-label={t('products.search.previousPage')}
                    disabled={page <= 1 || resultsLoading}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                    className="scoopy-secondary-button grid h-10 w-10 place-items-center disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="text-sm text-slate-300">
                    {t('products.search.pageLabel', { page, total: pagination.total_pages })}
                  </span>
                  <button
                    type="button"
                    aria-label={t('products.search.nextPage')}
                    disabled={page >= pagination.total_pages || resultsLoading}
                    onClick={() => setPage((current) => Math.min(pagination.total_pages, current + 1))}
                    className="scoopy-secondary-button grid h-10 w-10 place-items-center disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </nav>
              ) : null}
            </>
          ) : (
            <div className="scoopy-panel p-10 text-center">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-cyan-400/10 text-cyan-200">
                <Search className="h-5 w-5" />
              </div>
              <p className="mt-4 text-slate-300">{t('products.search.noFilteredResults')}</p>
              <button type="button" onClick={clearFilters} className="scoopy-primary-button mt-5 px-4 py-2 text-sm">
                {t('products.search.clearFilters')}
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
