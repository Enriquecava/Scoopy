import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SearchPage } from './SearchPage'
import { useTranslation } from '../../../shared/i18n'
import { useProductIdentifierLookup } from '../../products/hooks/useProductIdentifierLookup'
import { common, commonEn } from '../../../shared/i18n/common'

vi.mock('../../../shared/i18n', () => ({
  useTranslation: vi.fn(),
}))

vi.mock('../../products/hooks/useProductIdentifierLookup', () => ({
  useProductIdentifierLookup: vi.fn(),
}))

const copy = {
  'products.identifier.title': 'Identificar producto',
  'products.identifier.pageDescription': 'Obtén el identificador (ID) de un producto a partir de su enlace.',
  'products.identifier.formTitle': 'Pega el enlace del producto',
  'products.identifier.description': 'Añade hasta 7 enlaces de productos.',
  'products.identifier.providerLabel': 'Proveedor',
  'products.identifier.providerPlaceholder': 'Selecciona un proveedor',
  'products.identifier.urlLabel': 'URL del producto',
  'products.identifier.urlPlaceholder': 'https://tienda.example/producto',
  'products.identifier.batchLimit': '1 de 7 enlaces añadidos',
  'products.identifier.urlHint': 'Puedes añadir hasta 7 enlaces y consultar varios productos a la vez.',
  'products.identifier.addEntry': 'Añadir otro enlace',
  'products.identifier.searchButton': 'Identificar producto',
  'products.identifier.resultHeading': 'Resultado',
  'products.identifier.identifierLabel': 'Identificador (ID)',
  'products.identifier.providerResultLabel': 'Proveedor',
  'products.identifier.singleVariant': 'Sin variante',
  'products.identifier.variantLabel': 'Variante',
  'products.identifier.copy': 'Copiar',
  'products.identifier.searchAnother': 'Buscar otro',
}

function makeIdleLookup() {
  return {
    providers: [{ id: 1, name: 'Amazon' }],
    entries: [{ key: 0, providerId: 1, url: '' }],
    results: [],
    providersLoading: false,
    providersError: null,
    status: 'idle' as const,
    error: null,
    copyState: null,
    entriesValid: false,
    maxBatchItems: 7,
    loadProviders: vi.fn(),
    updateProviderId: vi.fn(),
    updateUrl: vi.fn(),
    addEntry: vi.fn(),
    removeEntry: vi.fn(),
    submit: vi.fn(),
    copyIdentifier: vi.fn(),
    searchAnother: vi.fn(),
  }
}

describe('SearchPage', () => {
  beforeEach(() => {
    vi.mocked(useTranslation).mockReturnValue({
      t: ((key: string) => copy[key as keyof typeof copy] ?? key) as never,
      locale: 'es',
      setLocale: vi.fn(),
    } as never)
    vi.mocked(useProductIdentifierLookup).mockReturnValue(makeIdleLookup() as never)
  })

  it('renders the identifier lookup within the Identificar producto page hierarchy', () => {
    const markup = renderToStaticMarkup(<SearchPage />)

    expect(markup).toContain('<h1')
    expect(markup).toContain('Identificar producto')
    expect(markup).toContain('Pega el enlace del producto')
    expect(markup).toContain('Amazon')
    expect(markup).toContain('URL del producto')
    expect(markup).toContain('Identificar producto')
    expect(markup).toContain('class="scoopy-identifier-add-link')
    expect(markup).toContain('Añadir otro enlace')
  })

  it('renders successful identifiers in a separate result panel', () => {
    vi.mocked(useProductIdentifierLookup).mockReturnValue({
      ...makeIdleLookup(),
      entries: [{ key: 0, providerId: 1, url: 'https://www.amazon.es/dp/B000123456' }],
      entriesValid: true,
      results: [{
        key: 0,
        providerId: 1,
        url: 'https://www.amazon.es/dp/B000123456',
        identifiers: [{ sku: 'B000123456', variante: null }],
        error: null,
        providerUrl: null,
      }],
    } as never)

    const markup = renderToStaticMarkup(<SearchPage />)

    expect(markup).toContain('Resultado')
    expect(markup).toContain('B000123456')
    expect(markup).toContain('Amazon')
    expect(markup).toContain('Buscar otro')
  })

  it('uses the translated Identificador label in navigation', () => {
    expect(common.identifier).toBe('Identificador')
    expect(commonEn.identifier).toBe('Identifier')
  })
})
