import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isAllowedIdentifierRequestUrl,
  isAllowedProductUrl,
} from '../function/identifierNetworkPolicy';

test('only accepts HTTPS product URLs for the selected provider', () => {
  assert.equal(isAllowedProductUrl(1, 'https://www.amazon.es/dp/ABC123'), true);
  assert.equal(isAllowedProductUrl(1, 'https://seller.amazon.es/dp/ABC123'), true);
  assert.equal(isAllowedProductUrl(1, 'https://example.com/dp/ABC123'), false);
  assert.equal(isAllowedProductUrl(1, 'http://www.amazon.es/dp/ABC123'), false);
  assert.equal(isAllowedProductUrl(1, 'https://user:pass@www.amazon.es/dp/ABC123'), false);
  assert.equal(isAllowedProductUrl(1, 'https://www.amazon.es:8443/dp/ABC123'), false);
});

test('blocks private or local request destinations and cross-provider navigations', () => {
  assert.equal(isAllowedIdentifierRequestUrl('http://127.0.0.1/admin', 1, false), false);
  assert.equal(isAllowedIdentifierRequestUrl('http://10.0.0.1/admin', 1, false), false);
  assert.equal(isAllowedIdentifierRequestUrl('http://2130706433/admin', 1, false), false);
  assert.equal(isAllowedIdentifierRequestUrl('http://host.docker.internal/admin', 1, false), false);
  assert.equal(isAllowedIdentifierRequestUrl('https://example.com/redirected', 1, true), false);
});

test('allows public web subresources while keeping top-level redirects on-provider', () => {
  assert.equal(isAllowedIdentifierRequestUrl('https://cdn.example.net/image.jpg', 1, false), true);
  assert.equal(isAllowedIdentifierRequestUrl('https://www.amazon.es/product', 1, true), true);
  assert.equal(isAllowedIdentifierRequestUrl('https://cdn.example.net/page', 1, true), false);
  assert.equal(isAllowedIdentifierRequestUrl('https://cdn.example.net:9443/image.jpg', 1, false), false);
});
