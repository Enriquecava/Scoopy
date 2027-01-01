import { useEffect, useMemo, useState } from 'react'
import {
  Check, ChevronDown, ChevronLeft, ChevronRight, Copy, Folder, LoaderCircle,
  Package, Search, Store, Tag, X,
} from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { apiClient } from '../../../shared/api/client'
import { useTranslation } from '../../../shared/i18n'
import { AddProductButton } from '../components/AddProductButton'
import { categoryIcon } from '../utils/categoryIcon'
import { providerLogoClass, providerLogoFile } from '../utils/providerLogo'

const DEFAULT_PAGE_SIZE = 10
const CATALOG_OPTION_PAGE_SIZE = 10
const SEARCH_DEBOUNCE_MS = 350

type CatalogItem = { id: number; name: string; product_count?: number }
type Pagination = { page: number; per_page: number; total_count: number; total_pages: number }
type CatalogResponse = { items: CatalogItem[]; pagination: Pagination }
type LatestOffer = { provider_name: string; ssn: string | null; price: number; currency: string; created_at: string }
type Product = {
  id: string | number
  name: string
  brand?: CatalogItem | null
  category?: CatalogItem | null
  latest_offer?: LatestOffer | null
}
type ProductsResponse = { products: Product[]; pagination: Pagination }
type SortOrder = 'relevance' | 'name_asc'
type CatalogView = 'all' | 'brands' | 'categories'

function parseIds(value: string | null) {
  return (value ?? '').split(',').map(Number).filter((id) => Number.isInteger(id) && id > 0)
}

function formatCurrency(value: number, currency: string, locale: string) {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(value)
  } catch {
    return `${value.toFixed(2)} ${currency}`
  }
}

export function ProductsPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { locale, t } = useTranslation()
  const [catalogView, setCatalogView] = useState<CatalogView>(() => {
    const view = searchParams.get('view')
    return view === 'brands' || view === 'categories' ? view : 'all'
  })
  const initialBrandIds = parseIds(searchParams.get('brand_ids') ?? searchParams.get('brand_id'))
  const initialCategoryIds = parseIds(searchParams.get('category_ids') ?? searchParams.get('category_id'))
  const [brands, setBrands] = useState<CatalogItem[]>([])
  const [categories, setCategories] = useState<CatalogItem[]>([])
  const [popularBrands, setPopularBrands] = useState<CatalogItem[]>([])
  const [popularCategories, setPopularCategories] = useState<CatalogItem[]>([])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogError, setCatalogError] = useState(false)
  const [productCount, setProductCount] = useState<number | null>(null)
  const [brandCount, setBrandCount] = useState<number | null>(null)
  const [categoryCount, setCategoryCount] = useState<number | null>(null)
  const [search, setSearch] = useState(searchParams.get('filter') ?? '')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [draftBrandIds, setDraftBrandIds] = useState(initialBrandIds)
  const [draftCategoryIds, setDraftCategoryIds] = useState(initialCategoryIds)
  const [activeBrandIds, setActiveBrandIds] = useState(initialBrandIds)
  const [activeCategoryIds, setActiveCategoryIds] = useState(initialCategoryIds)
  const [brandSearch, setBrandSearch] = useState('')
  const [categorySearch, setCategorySearch] = useState('')
  const [brandOptions, setBrandOptions] = useState<CatalogItem[]>([])
  const [categoryOptions, setCategoryOptions] = useState<CatalogItem[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [pagination, setPagination] = useState<Pagination | null>(null)
  const [resultsLoading, setResultsLoading] = useState(true)
  const [resultsError, setResultsError] = useState(false)
  const [sort, setSort] = useState<SortOrder>('relevance')
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [page, setPage] = useState(1)
  const [copiedProductId, setCopiedProductId] = useState<string | number | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [browseItems, setBrowseItems] = useState<CatalogItem[]>([])
  const [browsePagination, setBrowsePagination] = useState<Pagination | null>(null)

  const selectedBrands = useMemo(() => brands.filter((brand) => activeBrandIds.includes(brand.id)), [activeBrandIds, brands])
  const selectedCategories = useMemo(() => categories.filter((category) => activeCategoryIds.includes(category.id)), [activeCategoryIds, categories])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    if (catalogView === 'all') return
    let active = true
    const catalog = catalogView === 'brands' ? 'brands' : 'categories'
    apiClient.get<CatalogResponse>(`/${catalog}`, { params: { filter: debouncedSearch, page, per_page: pageSize } })
      .then(({ data }) => {
        if (!Array.isArray(data?.items) || !data?.pagination) throw new Error('Invalid catalog view response')
        if (!active) return
        setBrowseItems(data.items)
        setBrowsePagination(data.pagination)
      })
      .catch(() => {
        if (!active) return
        setBrowseItems([])
        setBrowsePagination(null)
      })
    return () => { active = false }
  }, [catalogView, debouncedSearch, page, pageSize])

  useEffect(() => {
    if (catalogView !== 'all') {
      setResultsLoading(false)
      return
    }
    let active = true
    setCatalogLoading(true)
    setCatalogError(false)
    Promise.all([
      apiClient.get<CatalogResponse>('/brands', { params: { sort: 'popular', page: 1, per_page: 3 } }),
      apiClient.get<CatalogResponse>('/categories', { params: { sort: 'popular', page: 1, per_page: 3 } }),
      apiClient.get<ProductsResponse>('/products', { params: { page: 1, per_page: 1 } }),
    ]).then(([brandResponse, categoryResponse, productsResponse]) => {
      if (!Array.isArray(brandResponse.data?.items) || !Array.isArray(categoryResponse.data?.items) || !productsResponse.data?.pagination) {
        throw new Error('Invalid products catalog summary')
      }
      if (!active) return
      setPopularBrands(brandResponse.data.items)
      setPopularCategories(categoryResponse.data.items)
      setBrands(brandResponse.data.items)
      setCategories(categoryResponse.data.items)
      setBrandOptions(brandResponse.data.items)
      setCategoryOptions(categoryResponse.data.items)
      setBrandCount(brandResponse.data.pagination.total_count)
      setCategoryCount(categoryResponse.data.pagination.total_count)
      setProductCount(productsResponse.data.pagination.total_count)
    }).catch(() => {
      if (active) setCatalogError(true)
    }).finally(() => {
      if (active) setCatalogLoading(false)
    })
    return () => { active = false }
  }, [reloadKey])

  useEffect(() => {
    const controller = new AbortController()
    const term = brandSearch.trim()
    if (!term) {
      setBrandOptions(popularBrands)
      return () => controller.abort()
    }
    const timer = window.setTimeout(() => {
      apiClient.get<CatalogResponse>('/brands', {
        params: { filter: term, page: 1, per_page: CATALOG_OPTION_PAGE_SIZE }, signal: controller.signal,
      }).then(({ data }) => {
        if (Array.isArray(data?.items)) {
          setBrandOptions(data.items)
          setBrands((current) => [...new Map([...current, ...data.items].map((item) => [item.id, item])).values()])
        }
      }).catch(() => {
        if (!controller.signal.aborted) setBrandOptions([])
      })
    }, 180)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [brandSearch, popularBrands])

  useEffect(() => {
    const controller = new AbortController()
    const term = categorySearch.trim()
    if (!term) {
      setCategoryOptions(popularCategories)
      return () => controller.abort()
    }
    const timer = window.setTimeout(() => {
      apiClient.get<CatalogResponse>('/categories', {
        params: { filter: term, page: 1, per_page: CATALOG_OPTION_PAGE_SIZE }, signal: controller.signal,
      }).then(({ data }) => {
        if (Array.isArray(data?.items)) {
          setCategoryOptions(data.items)
          setCategories((current) => [...new Map([...current, ...data.items].map((item) => [item.id, item])).values()])
        }
      }).catch(() => {
        if (!controller.signal.aborted) setCategoryOptions([])
      })
    }, 180)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [categorySearch, popularCategories])

  useEffect(() => {
    let active = true
    const params: Record<string, string | number> = { page, per_page: pageSize, sort }
    if (debouncedSearch) params.filter = debouncedSearch
    if (activeBrandIds.length) params.brand_ids = activeBrandIds.join(',')
    if (activeCategoryIds.length) params.category_ids = activeCategoryIds.join(',')
    setResultsLoading(true)
    setResultsError(false)
    apiClient.get<ProductsResponse>('/products', { params })
      .then(({ data }) => {
        if (!Array.isArray(data?.products) || !data?.pagination) throw new Error('Invalid products response')
        if (!active) return
        setProducts(data.products)
        setPagination(data.pagination)
      })
      .catch(() => {
        if (!active) return
        setProducts([])
        setPagination(null)
        setResultsError(true)
      })
      .finally(() => { if (active) setResultsLoading(false) })
    return () => { active = false }
  }, [activeBrandIds, activeCategoryIds, catalogView, debouncedSearch, page, pageSize, reloadKey, sort])

  const toggleId = (ids: number[], id: number) => ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]
  const applyFilters = () => {
    setActiveBrandIds(draftBrandIds)
    setActiveCategoryIds(draftCategoryIds)
    setPage(1)
  }
  const clearFilters = () => {
    setCatalogView('all')
    navigate('/products', { replace: true })
    setDraftBrandIds([])
    setDraftCategoryIds([])
    setActiveBrandIds([])
    setActiveCategoryIds([])
    setBrandSearch('')
    setCategorySearch('')
    setSearch('')
    setDebouncedSearch('')
    setPage(1)
  }
  const openPopularBrand = (id: number) => {
    setCatalogView('all')
    const next = toggleId(activeBrandIds, id)
    setActiveBrandIds(next)
    setDraftBrandIds(next)
    setPage(1)
  }
  const openPopularCategory = (id: number) => {
    setCatalogView('all')
    const next = toggleId(activeCategoryIds, id)
    setActiveCategoryIds(next)
    setDraftCategoryIds(next)
    setPage(1)
  }
  const copyProductReference = async (product: Product) => {
    const value = product.latest_offer?.ssn ?? String(product.id)
    try {
      await navigator.clipboard.writeText(value)
      setCopiedProductId(product.id)
      window.setTimeout(() => setCopiedProductId((current) => current === product.id ? null : current), 1500)
    } catch {
      setCopiedProductId(null)
    }
  }

  const resultStart = pagination && pagination.total_count > 0 ? (pagination.page - 1) * pagination.per_page + 1 : 0
  const resultEnd = pagination ? Math.min(pagination.page * pagination.per_page, pagination.total_count) : 0
  const totalActiveFilters = activeBrandIds.length + activeCategoryIds.length

  return (
    <div className="scoopy-products-page">
      <header className="scoopy-products-heading">
        <div>
          <h1 className="scoopy-page-title">{catalogView === 'brands' ? t('products.mosaic.brandsTitle') : catalogView === 'categories' ? t('products.mosaic.categoriesTitle') : t('products.catalog.title')}</h1>
          <p>{t('products.catalog.subtitle')}</p>
        </div>
        <AddProductButton onProductCreated={() => { setPage(1); setReloadKey((key) => key + 1) }} />
      </header>

      {catalogError ? <p role="alert" className="scoopy-products-error">{t('products.search.loadError')}</p> : null}

      <section className="scoopy-products-stats" aria-label={t('products.catalog.summary')}>
        <article className="scoopy-panel scoopy-products-stat"><Package aria-hidden="true" /><div><span>{t('products.catalog.products')}</span><strong>{catalogLoading ? '—' : (productCount ?? 0).toLocaleString(locale)}</strong></div></article>
        <article className="scoopy-panel scoopy-products-stat"><Tag aria-hidden="true" /><div><span>{t('products.catalog.brands')}</span><strong>{catalogLoading ? '—' : (brandCount ?? 0).toLocaleString(locale)}</strong></div></article>
        <article className="scoopy-panel scoopy-products-stat"><Folder aria-hidden="true" /><div><span>{t('products.catalog.categories')}</span><strong>{catalogLoading ? '—' : (categoryCount ?? 0).toLocaleString(locale)}</strong></div></article>
      </section>

      <section className="scoopy-products-popular" aria-label={t('products.catalog.popularCatalogs')}>
        <article className="scoopy-panel scoopy-products-popular-panel">
          <header><h2><Tag aria-hidden="true" />{t('products.catalog.popularBrands')}</h2><button type="button" onClick={() => { setCatalogView('brands'); setSearch(''); setDebouncedSearch(''); setPage(1); navigate('/products?view=brands', { replace: true }) }}>{t('products.catalog.viewAll')}<ChevronRight aria-hidden="true" /></button></header>
          <div className="scoopy-products-popular-items">{popularBrands.map((brand) => <button key={brand.id} type="button" onClick={() => openPopularBrand(brand.id)}>
            <span className="scoopy-products-popular-icon"><Store aria-hidden="true" /></span><span><strong>{brand.name}</strong><small>{(brand.product_count ?? 0).toLocaleString(locale)}</small></span><ChevronRight aria-hidden="true" />
          </button>)}</div>
        </article>
        <article className="scoopy-panel scoopy-products-popular-panel">
          <header><h2><Folder aria-hidden="true" />{t('products.catalog.popularCategories')}</h2><button type="button" onClick={() => { setCatalogView('categories'); setSearch(''); setDebouncedSearch(''); setPage(1); navigate('/products?view=categories', { replace: true }) }}>{t('products.catalog.viewAll')}<ChevronRight aria-hidden="true" /></button></header>
          <div className="scoopy-products-popular-items">{popularCategories.map((category) => {
            const Icon = categoryIcon(category.name)
            return <button key={category.id} type="button" onClick={() => openPopularCategory(category.id)}>
              <span className="scoopy-products-popular-icon"><Icon aria-hidden="true" /></span><span><strong>{category.name}</strong><small>{(category.product_count ?? 0).toLocaleString(locale)}</small></span><ChevronRight aria-hidden="true" />
            </button>
          })}</div>
        </article>
      </section>

      {catalogView === 'all' ? <div className="scoopy-products-layout">
        <aside className="scoopy-panel scoopy-products-filters" aria-label={t('products.catalog.filters')}>
          <header className="scoopy-products-filter-header"><h2>{t('products.catalog.filters')}</h2><button type="button" onClick={clearFilters}>{t('products.search.clearFilters')}</button></header>
          {totalActiveFilters ? <section className="scoopy-products-applied" aria-label={t('products.catalog.appliedFilters', { count: totalActiveFilters })}>
            <h3>{t('products.catalog.appliedFilters', { count: totalActiveFilters })}</h3><div>
              {selectedBrands.map((brand) => <button key={`brand-${brand.id}`} type="button" onClick={() => { const next = activeBrandIds.filter((id) => id !== brand.id); setActiveBrandIds(next); setDraftBrandIds(next); setPage(1) }}>{brand.name}<X aria-hidden="true" /></button>)}
              {selectedCategories.map((category) => <button key={`category-${category.id}`} type="button" onClick={() => { const next = activeCategoryIds.filter((id) => id !== category.id); setActiveCategoryIds(next); setDraftCategoryIds(next); setPage(1) }}>{category.name}<X aria-hidden="true" /></button>)}
            </div>
          </section> : null}

          <details className="scoopy-products-filter-group" open>
            <summary>{t('products.search.brandFilter')}<ChevronDown aria-hidden="true" /></summary>
            <label className="scoopy-products-filter-search"><Search aria-hidden="true" /><span className="sr-only">{t('products.catalog.searchBrand')}</span><input value={brandSearch} onChange={(event) => setBrandSearch(event.target.value)} placeholder={t('products.catalog.searchBrand')} /></label>
            <div className="scoopy-products-filter-options">{brandOptions.map((brand) => <label key={brand.id}><input type="checkbox" checked={draftBrandIds.includes(brand.id)} onChange={() => setDraftBrandIds((current) => toggleId(current, brand.id))} /><span>{brand.name}</span><small>{brand.product_count ?? 0}</small></label>)}{!brandOptions.length ? <p>{t('products.catalog.noCatalogMatches')}</p> : null}</div>
          </details>
          <details className="scoopy-products-filter-group" open>
            <summary>{t('products.search.categoryFilter')}<ChevronDown aria-hidden="true" /></summary>
            <label className="scoopy-products-filter-search"><Search aria-hidden="true" /><span className="sr-only">{t('products.catalog.searchCategory')}</span><input value={categorySearch} onChange={(event) => setCategorySearch(event.target.value)} placeholder={t('products.catalog.searchCategory')} /></label>
            <div className="scoopy-products-filter-options">{categoryOptions.map((category) => <label key={category.id}><input type="checkbox" checked={draftCategoryIds.includes(category.id)} onChange={() => setDraftCategoryIds((current) => toggleId(current, category.id))} /><span>{category.name}</span><small>{category.product_count ?? 0}</small></label>)}{!categoryOptions.length ? <p>{t('products.catalog.noCatalogMatches')}</p> : null}</div>
          </details>
          <button type="button" className="scoopy-primary-button scoopy-products-apply" onClick={applyFilters}><Search aria-hidden="true" />{t('products.catalog.applyFilters')}</button>
        </aside>

        <section className="scoopy-panel scoopy-products-results" aria-label={t('products.catalog.results')}>
          <div className="scoopy-products-search-row">
            <label className="scoopy-products-main-search"><Search aria-hidden="true" /><span className="sr-only">{t('products.search.label')}</span><input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder={t('products.catalog.searchPlaceholder')} />{search ? <button type="button" onClick={() => setSearch('')} aria-label={t('products.search.clearFilters')}><X aria-hidden="true" /></button> : null}</label>
            <label className="scoopy-products-sort">{t('products.catalog.sortBy')}<select value={sort} onChange={(event) => { setSort(event.target.value as SortOrder); setPage(1) }}><option value="relevance">{t('products.catalog.relevance')}</option><option value="name_asc">{t('products.catalog.nameAscending')}</option></select></label>
          </div>

          <div className="scoopy-products-results-meta">
            <strong>{pagination ? pagination.total_count.toLocaleString(locale) : '—'} {t('products.catalog.products').toLocaleLowerCase(locale)}</strong>
            {pagination ? <span>{t('products.search.resultCount', { from: resultStart, to: resultEnd, count: pagination.total_count })}</span> : null}
            <label>{t('products.catalog.pageSize')}<select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1) }}><option value={10}>10</option><option value={25}>25</option><option value={50}>50</option><option value={100}>100</option></select></label>
            {pagination && pagination.total_pages > 1 ? <nav className="scoopy-products-pagination" aria-label={t('products.search.resultsTitle')}><button type="button" aria-label={t('products.search.previousPage')} disabled={page <= 1 || resultsLoading} onClick={() => setPage((current) => Math.max(1, current - 1))}><ChevronLeft aria-hidden="true" /></button><span>{t('products.search.pageLabel', { page: pagination.page, total: pagination.total_pages })}</span><button type="button" aria-label={t('products.search.nextPage')} disabled={page >= pagination.total_pages || resultsLoading} onClick={() => setPage((current) => Math.min(pagination.total_pages, current + 1))}><ChevronRight aria-hidden="true" /></button></nav> : null}
          </div>

          {resultsLoading ? <div className="scoopy-products-state"><LoaderCircle aria-hidden="true" className="animate-spin" />{t('products.search.loading')}</div>
            : resultsError ? <div role="alert" className="scoopy-products-error">{t('products.search.error')}</div>
              : products.length ? <div className="scoopy-products-list">{products.map((product) => {
                const Icon = categoryIcon(product.category?.name ?? '')
                const reference = product.latest_offer?.ssn ?? String(product.id)
                return <article className="scoopy-products-row" key={product.id}>
                  <Link to={`/products/${product.id}`} className="scoopy-products-row-main"><span className="scoopy-products-thumbnail"><Icon aria-hidden="true" /></span><span className="scoopy-products-description"><strong>{product.name}</strong><small>{[product.brand?.name, product.category?.name].filter(Boolean).join(' · ') || t('products.detail.productLabel')}</small><span className="scoopy-products-reference">{t('products.catalog.identifier')}: {reference}</span></span></Link>
                  <div className="scoopy-products-offer">{product.latest_offer?.provider_name ? (providerLogoFile(product.latest_offer.provider_name)
                    ? <img className={providerLogoClass(product.latest_offer.provider_name)} src={`/providers/${providerLogoFile(product.latest_offer.provider_name)}`} alt="" />
                    : <Store aria-hidden="true" />) : <Store aria-hidden="true" />}<span>{product.latest_offer?.provider_name ?? t('products.catalog.noCurrentOffer')}</span></div>
                  <strong className="scoopy-products-price">{product.latest_offer ? formatCurrency(product.latest_offer.price, product.latest_offer.currency, locale) : '—'}</strong>
                  <button className="scoopy-products-copy" type="button" onClick={() => void copyProductReference(product)} aria-label={copiedProductId === product.id ? t('products.catalog.copiedIdentifier') : t('products.catalog.copyIdentifier')} title={copiedProductId === product.id ? t('products.catalog.copiedIdentifier') : t('products.catalog.copyIdentifier')}>{copiedProductId === product.id ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</button>
                  <Link className="scoopy-products-row-open" to={`/products/${product.id}`} aria-label={t('products.catalog.openProduct', { name: product.name })}><ChevronRight aria-hidden="true" /></Link>
                </article>
              })}</div> : <div className="scoopy-products-state">{t('products.search.noFilteredResults')}</div>}
        </section>
      </div> : <section className="scoopy-panel scoopy-products-browse">
        <label className="scoopy-products-main-search"><Search aria-hidden="true" /><span className="sr-only">{catalogView === 'brands' ? t('products.catalog.searchBrand') : t('products.catalog.searchCategory')}</span><input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder={catalogView === 'brands' ? t('products.catalog.searchBrand') : t('products.catalog.searchCategory')} /></label>
        <div className="scoopy-products-browse-grid">{browseItems.map((item) => {
          const Icon = catalogView === 'brands' ? Store : categoryIcon(item.name)
          return <button key={item.id} type="button" onClick={() => {
            setCatalogView('all')
            if (catalogView === 'brands') { setActiveBrandIds([item.id]); setDraftBrandIds([item.id]); setActiveCategoryIds([]); setDraftCategoryIds([]) }
            else { setActiveCategoryIds([item.id]); setDraftCategoryIds([item.id]); setActiveBrandIds([]); setDraftBrandIds([]) }
            setPage(1)
            navigate('/products', { replace: true })
          }}><Icon aria-hidden="true" /><span>{item.name}</span><small>{(item.product_count ?? 0).toLocaleString(locale)}</small><ChevronRight aria-hidden="true" /></button>
        })}</div>
        {browsePagination && browsePagination.total_pages > 1 ? <nav className="scoopy-products-pagination" aria-label={t('products.search.resultsTitle')}><button type="button" aria-label={t('products.search.previousPage')} disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}><ChevronLeft aria-hidden="true" /></button><span>{t('products.search.pageLabel', { page: browsePagination.page, total: browsePagination.total_pages })}</span><button type="button" aria-label={t('products.search.nextPage')} disabled={page >= browsePagination.total_pages} onClick={() => setPage((current) => Math.min(browsePagination.total_pages, current + 1))}><ChevronRight aria-hidden="true" /></button></nav> : null}
      </section>}
    </div>
  )
}
