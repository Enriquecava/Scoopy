import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { InlinePresentationEditor, ProductAdminActions, PresentationAdminControls } from './ProductDetailPage'
import { ProductEnrichment } from '../components/ProductEnrichment'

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
