import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { formatAxisCurrency, InlinePresentationEditor, PriceHistoryRangeFilters, ProductAdminActions, PresentationAdminControls } from './ProductDetailPage'
import { ProductEnrichment } from '../components/ProductEnrichment'
import { ProviderOfferCard } from '../components/ProviderOfferCard'

vi.mock('../../../shared/i18n', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'es' }),
}))

const presentations = [
  {
    id: 21,
    unit: { value: '240' },
    unit_measure: {
      name: 'pañales',
      normalization_dimension: 'count' as const,
      normalization_factor: 240,
      normalized_unit: 'pañal',
    },
  },
  {
    id: 22,
    unit: { value: '348' },
    unit_measure: {
      name: 'pañales',
      normalization_dimension: 'count' as const,
      normalization_factor: 348,
      normalized_unit: 'pañal',
    },
  },
]

describe('Product detail admin presentation controls', () => {
  it('shows product edit actions only to administrators', () => {
    const adminMarkup = renderToStaticMarkup(
      <ProductAdminActions role="admin" isEditing={false} isSaving={false} onEdit={vi.fn()} onSave={vi.fn()} onCancel={vi.fn()} onDelete={vi.fn()} />,
    )
    const userMarkup = renderToStaticMarkup(
      <ProductAdminActions role="user" isEditing={false} isSaving={false} onEdit={vi.fn()} onSave={vi.fn()} onCancel={vi.fn()} onDelete={vi.fn()} />,
    )

    expect(adminMarkup).toContain('aria-label="admin.editProduct"')
    expect(adminMarkup).toContain('admin.deleteProduct')
    expect(userMarkup).toBe('')
  })

  it('shows save and cancel controls while the product is in edit mode', () => {
    const markup = renderToStaticMarkup(
      <ProductAdminActions role="admin" isEditing isSaving={false} onEdit={vi.fn()} onSave={vi.fn()} onCancel={vi.fn()} onDelete={vi.fn()} />,
    )

    expect(markup).toContain('admin.saveProduct')
    expect(markup).toContain('aria-label="admin.cancel"')
    expect(markup).not.toContain('admin.editProduct')
  })

  it('renders offer presentation selectors and edit buttons for admins only', () => {
    const adminMarkup = renderToStaticMarkup(
      <PresentationAdminControls
        role="admin"
        providerName="Amazon"
        currentPresentation={presentations[0]}
        presentations={presentations}
        editing={false}
        onReassign={vi.fn()}
        onEdit={vi.fn()}
      />,
    )
    const userMarkup = renderToStaticMarkup(
      <PresentationAdminControls
        role="user"
        providerName="Amazon"
        currentPresentation={presentations[0]}
        presentations={presentations}
        editing={false}
        onReassign={vi.fn()}
        onEdit={vi.fn()}
      />,
    )

    expect(adminMarkup).toContain('<select')
    expect(adminMarkup).toContain('240 pañales')
    expect(adminMarkup).toContain('348 pañales')
    expect(adminMarkup).toContain('products.enrichment.editPresentation')
    expect(userMarkup).not.toContain('<select')
    expect(userMarkup).not.toContain('<button')
    expect(userMarkup).toContain('240 pañales')
  })

  it('renders an inline editor for an existing presentation and for a new one', () => {
    const editMarkup = renderToStaticMarkup(
      <InlinePresentationEditor productId="p-1" presentation={presentations[0]} onCancel={vi.fn()} onSaved={vi.fn()} />,
    )
    const createMarkup = renderToStaticMarkup(
      <InlinePresentationEditor productId="p-1" presentation={null} onCancel={vi.fn()} onSaved={vi.fn()} />,
    )

    expect(editMarkup).toContain('products.enrichment.editPresentation')
    expect(editMarkup).toContain('type="number"')
    expect(createMarkup).toContain('products.enrichment.addPresentation')
    expect(createMarkup).toContain('type="submit"')
  })

  it('keeps presentation editing out of the expanded administration tools', () => {
    const markup = renderToStaticMarkup(
      <ProductEnrichment
        product={{ id: 'product-1', brand: null, category: null, presentations, providers_products: [] }}
        onChanged={vi.fn()}
        showCatalogFields={false}
        showPresentationFields={false}
      />,
    )

    expect(markup).not.toContain('products.enrichment.presentationEditHint')
    expect(markup).not.toContain('products.enrichment.reassignmentHint')
    expect(markup).toContain('products.enrichment.addListing')
  })
})

describe('ProviderOfferCard', () => {
  it('renders provider identity, format, both prices, status and best price styling', () => {
    const markup = renderToStaticMarkup(
      <ProviderOfferCard
        providerName="Amazon"
        ssn="ASIN-1"
        presentationControl={<span>1 L</span>}
        packagePrice="18,99 €"
        normalizedPrice="18,99 €/L"
        active
        isBestPrice
        incidentSince={null}
        priceDate="hoy"
      />,
    )

    expect(markup).toContain('Amazon')
    expect(markup).toContain('/providers/amazon.svg')
    expect(markup).toContain('ASIN-1')
    expect(markup).toContain('1 L')
    expect(markup).toContain('18,99 €')
    expect(markup).toContain('18,99 €/L')
    expect(markup).toContain('products.detail.active')
    expect(markup).toContain('products.detail.bestPrice')
    expect(markup).toContain('scoopy-best-price-card')
  })

  it('shows inactive status and omits the best price badge for a non-winning offer', () => {
    const markup = renderToStaticMarkup(
      <ProviderOfferCard
        providerName="Proveedor desconocido"
        ssn={null}
        presentationControl={<span>Formato</span>}
        packagePrice="Sin precios registrados"
        normalizedPrice={null}
        active={false}
        isBestPrice={false}
        incidentSince="ayer"
        priceDate={null}
      />,
    )

    expect(markup).toContain('Proveedor desconocido')
    expect(markup).toContain('products.detail.inactive')
    expect(markup).toContain('products.detail.incidentSince')
    expect(markup).not.toContain('products.detail.bestPrice')
    expect(markup).not.toContain('scoopy-best-price-card')
  })
})

describe('price history controls and axis formatting', () => {
  it('renders all five ranges and marks the selected range', () => {
    const markup = renderToStaticMarkup(
      <PriceHistoryRangeFilters selectedPeriod="1_month" onSelect={vi.fn()} />,
    )

    expect(markup).toContain('products.detail.periods.15Days')
    expect(markup).toContain('products.detail.periods.oneMonth')
    expect(markup).toContain('products.detail.periods.threeMonths')
    expect(markup).toContain('products.detail.periods.oneYear')
    expect(markup).toContain('products.detail.periods.all')
    expect(markup).toContain('aria-pressed="true"')
  })

  it('formats vertical-axis values with the selected currency and locale', () => {
    expect(formatAxisCurrency(24, 'es-ES', 'EUR')).toContain('24,00')
    expect(formatAxisCurrency(24, 'es-ES', 'EUR')).toContain('€')
  })
})
