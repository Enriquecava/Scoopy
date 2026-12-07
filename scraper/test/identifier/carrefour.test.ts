import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BrowserContext, Page } from '@playwright/test';
import { carrefourIdentifier } from '../../identifier/carrefour';

function mockContext(structuredData: string[]): BrowserContext {
  const page = {
    goto: async () => {},
    locator: () => ({
      allTextContents: async () => structuredData,
    }),
  };

  return {
    newPage: async () => page as unknown as Page,
  } as unknown as BrowserContext;
}

test('extracts Carrefour SKU from Product JSON-LD with no variant', async () => {
  const structuredData = [
    JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'Agua de perfume para mujer Les Cosmetiques Luna 100 ml.',
      sku: '6025910000',
      gtin13: '8431876286649',
    }),
  ];

  const variants = await carrefourIdentifier({
    context: mockContext(structuredData),
    productUrl: 'https://www.carrefour.es/producto',
  });

  assert.deepEqual(variants, [
    { variante: null, productId: '6025910000' },
  ]);
});

test('returns no identifier when no Product JSON-LD has a SKU', async () => {
  const structuredData = [
    JSON.stringify({ '@type': 'Product', name: 'Product without SKU' }),
    JSON.stringify({ '@type': 'WebPage', name: 'Not a product' }),
  ];

  const variants = await carrefourIdentifier({
    context: mockContext(structuredData),
    productUrl: 'https://www.carrefour.es/producto',
  });

  assert.deepEqual(variants, []);
});
