import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { CatalogManager } from './CatalogManager'
import { ADMIN_CATALOG_PAGE_SIZE, catalogListParams, catalogResultRange } from '../utils/catalogPagination'

vi.mock('../../../shared/i18n', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

describe('CatalogManager pagination and search', () => {
  it('renders the server-backed catalog search control', () => {
    const markup = renderToStaticMarkup(<CatalogManager catalog="brands" title="admin.brands" />)

    expect(markup).toContain('type="search"')
    expect(markup).toContain('placeholder="admin.searchCatalog"')
    expect(markup).toContain('<span class="sr-only">admin.searchCatalog</span>')
  })

  it('builds list requests with a trimmed search and the configured page size', () => {
    expect(ADMIN_CATALOG_PAGE_SIZE).toBe(10)
    expect(catalogListParams('  Salon Care  ', 3)).toEqual({
      filter: 'Salon Care',
      page: 3,
      per_page: 10,
    })
  })

  it('calculates the visible result range from server pagination metadata', () => {
    expect(catalogResultRange({ page: 3, per_page: 10, total_count: 24, total_pages: 3 })).toEqual({
      from: 21,
      to: 24,
    })
    expect(catalogResultRange({ page: 1, per_page: 10, total_count: 0, total_pages: 0 })).toEqual({
      from: 0,
      to: 0,
    })
  })
})
