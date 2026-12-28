import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { ProductsPage } from './ProductsPage'

vi.mock('../../../shared/i18n', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'es', setLocale: vi.fn() }),
}))

vi.mock('../components/AddProductButton', () => ({
  AddProductButton: () => <button type="button">products.addProduct.button</button>,
}))

describe('ProductsPage', () => {
  it('renders the catalog dashboard structure and name, ID, or reference search', () => {
    const markup = renderToStaticMarkup(<MemoryRouter><ProductsPage /></MemoryRouter>)

    expect(markup).toContain('products.catalog.title')
    expect(markup).toContain('products.catalog.popularBrands')
    expect(markup).toContain('products.catalog.popularCategories')
    expect(markup).toContain('products.catalog.searchPlaceholder')
    expect(markup).toContain('products.catalog.applyFilters')
    expect(markup).toContain('<option value="10" selected="">10</option>')
    expect(markup).toContain('<option value="25">25</option>')
    expect(markup).toContain('<option value="50">50</option>')
    expect(markup).toContain('<option value="100">100</option>')
  })

  it('does not render price or availability filters or a follow status', () => {
    const markup = renderToStaticMarkup(<MemoryRouter><ProductsPage /></MemoryRouter>)

    expect(markup).not.toContain('Rango de precio')
    expect(markup).not.toContain('Disponibilidad')
    expect(markup).not.toContain('En seguimiento')
  })
})
