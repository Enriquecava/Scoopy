import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LanguageProvider, useTranslation } from './provider'

function TranslationProbe() {
  const { t } = useTranslation()

  return createElement(
    'div',
    null,
    t('products.identifier.description', { max: 7 }),
    '|',
    t('products.identifier.batchLimit', { current: 5, max: 7 }),
    '|',
    t('products.identifier.resultLabel', { provider: 'Druni' }),
    '|',
    t('common.productsLoaded', { count: 5 }),
  )
}

describe('LanguageProvider interpolation', () => {
  it('replaces double-brace and legacy single-brace placeholders', () => {
    const markup = renderToStaticMarkup(
      createElement(LanguageProvider, null, createElement(TranslationProbe)),
    )

    expect(markup).toContain('Añade la URL de la ficha del producto de Amazon, Carrefour, El Corte Inglés u otro proveedor.')
    expect(markup).toContain('5 de 7 enlaces añadidos')
    expect(markup).toContain('Identificadores de Druni')
    expect(markup).toContain('5 productos cargados')
    expect(markup).not.toContain('{max}')
    expect(markup).not.toContain('{{max}}')
  })
})
