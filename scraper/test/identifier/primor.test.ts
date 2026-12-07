import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BrowserContext, Page, Request, Response, Route } from '@playwright/test';
import { primorIdentifier } from '../../identifier/primor';

const requestedUrl = 'https://www.primor.eu/es_es/rabanne-one-million.html?#854=66334';

function feedResponse(data: unknown, feedId: string): Response {
  return {
    url: () => `https://rcm.frizbit.com/feed/2X9p/${feedId}`,
    json: async () => data,
  } as unknown as Response;
}

function mockContext(responses: Response[]): BrowserContext {
  let feedRouteHandler: ((route: Route) => Promise<void>) | undefined;
  const page = {
    goto: async () => {
      if (!feedRouteHandler) {
        throw new Error('Primor feed route must be registered before navigation');
      }

      for (const response of responses) {
        const request = {
          response: async () => response,
        } as unknown as Request;
        const route = {
          request: () => request,
          continue: async () => {},
        } as Route;
        await feedRouteHandler(route);
      }
    },
    route: async (
      pattern: string,
      handler: (route: Route) => Promise<void>,
    ) => {
      assert.equal(pattern, 'https://rcm.frizbit.com/feed/2X9p/**');
      feedRouteHandler = handler;
    },
  };

  return {
    newPage: async () => page as unknown as Page,
  } as unknown as BrowserContext;
}

test('selects the feed matching the submitted URL and returns every variant', async () => {
  const otherProduct = feedResponse({
    product_id: 'OTHER',
    product_url: 'https://www.primor.eu/es_es/another-product.html',
    variation: '100 ml',
    variations: [],
  }, 'OTHER');
  const matchingProduct = feedResponse({
    product_id: '4AM04258',
    product_url: requestedUrl,
    variation: '30 ml',
    variations: [
      { product_id: '4AM03247', variation: '200 ml' },
      { product_id: '4AM03248', variation: '100 ml' },
      { product_id: '4AM03249', variation: '50 ml' },
    ],
  }, '4AM04258');

  const variants = await primorIdentifier({
    context: mockContext([otherProduct, matchingProduct]),
    productUrl: requestedUrl,
  });

  assert.deepEqual(variants, [
    { variante: '30 ml', productId: '4AM04258' },
    { variante: '200 ml', productId: '4AM03247' },
    { variante: '100 ml', productId: '4AM03248' },
    { variante: '50 ml', productId: '4AM03249' },
  ]);
});

test('returns the current product with a null variant when it is the only SKU', async () => {
  const response = feedResponse({
    product_id: '6XS03713',
    product_url: requestedUrl,
    variation: '50 ml',
    variations: [],
  }, '6XS03713');

  const variants = await primorIdentifier({
    context: mockContext([response]),
    productUrl: requestedUrl,
  });

  assert.deepEqual(variants, [
    { variante: null, productId: '6XS03713' },
  ]);
});

test('matches the product path when Primor adds its default variant fragment', async () => {
  const response = feedResponse({
    product_id: '4AM02783',
    product_url: 'https://www.primor.eu/es_es/rabanne-one-million-parfum-112411.html?#854=66330',
    variation: '50 ml',
    variations: [
      { product_id: '4AM02784', variation: '100 ml' },
    ],
  }, '4AM02783');

  const variants = await primorIdentifier({
    context: mockContext([response]),
    productUrl: 'https://www.primor.eu/es_es/rabanne-one-million-parfum-112411.html',
  });

  assert.deepEqual(variants, [
    { variante: '50 ml', productId: '4AM02783' },
    { variante: '100 ml', productId: '4AM02784' },
  ]);
});
