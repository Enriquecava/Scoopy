import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from '@playwright/test';
import { ProductPage } from '../page/amazon/productPage';

function createProductPage(value: string | null): ProductPage {
  const identifierLocator = {
    waitFor: async () => undefined,
    textContent: async () => value,
  };
  const page = {
    locator: () => ({
      filter: () => ({
        locator: () => ({
          first: () => identifierLocator,
        }),
      }),
    }),
  } as unknown as Page;

  return new ProductPage(page);
}

test('returns a trimmed ASIN', async () => {
  assert.equal(await createProductPage(' B01F2LA68W ').getAsin(), 'B01F2LA68W');
});

test('fails explicitly when the ASIN text is missing or empty', async () => {
  await assert.rejects(createProductPage(null).getAsin(), /Amazon ASIN not found/);
  await assert.rejects(createProductPage('   ').getAsin(), /Amazon ASIN not found/);
});
