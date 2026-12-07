import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { once } from 'node:events';
import test from 'node:test';
import { createVerifierServer } from '../function/verifierServer';
import { ProductIdentifierError } from '../function/identify';

async function startServer(server: ReturnType<typeof createVerifierServer>) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address() as AddressInfo;
  return `http://127.0.0.1:${address.port}`;
}

async function stopServer(server: ReturnType<typeof createVerifierServer>) {
  server.close();
  await once(server, 'close');
}

test('POST /identify returns extracted variants', async () => {
  const variants = [{ variante: '50 ml', sku: '4AM02783' }];
  const calls: Array<[number, string]> = [];
  const server = createVerifierServer({
    verifyProductExist: async () => 'verified.png',
    extractProductIdentifier: async (providerId, productUrl) => {
      calls.push([providerId, productUrl]);
      return variants;
    },
  });
  const baseUrl = await startServer(server);

  try {
    const response = await fetch(`${baseUrl}/identify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider_id: 3,
        product_url: 'https://www.primor.eu/es_es/product.html',
      }),
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { identifiers: variants });
    assert.deepEqual(calls, [[3, 'https://www.primor.eu/es_es/product.html']]);
  } finally {
    await stopServer(server);
  }
});

test('POST /identify rejects unsupported providers before extraction', async () => {
  const server = createVerifierServer({
    verifyProductExist: async () => 'verified.png',
    extractProductIdentifier: async () => {
      throw new Error('Extractor should not be called for invalid input');
    },
  });
  const baseUrl = await startServer(server);

  try {
    const response = await fetch(`${baseUrl}/identify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider_id: 99, product_url: 'https://example.com/product' }),
    });

    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'invalid_request' });
  } finally {
    await stopServer(server);
  }
});

test('POST /identify returns a not-found response when no SKU is found', async () => {
  const server = createVerifierServer({
    verifyProductExist: async () => 'verified.png',
    extractProductIdentifier: async () => {
      throw new ProductIdentifierError('identifier_not_found');
    },
  });
  const baseUrl = await startServer(server);

  try {
    const response = await fetch(`${baseUrl}/identify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider_id: 1, product_url: 'https://www.amazon.es/dp/ABC123' }),
    });

    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'identifier_not_found' });
  } finally {
    await stopServer(server);
  }
});

test('POST /verify keeps returning the screenshot filename', async () => {
  const calls: Array<[number, string]> = [];
  const server = createVerifierServer({
    verifyProductExist: async (providerId, ssn) => {
      calls.push([providerId, ssn]);
      return 'verified.png';
    },
    extractProductIdentifier: async () => [],
  });
  const baseUrl = await startServer(server);

  try {
    const response = await fetch(`${baseUrl}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider_id: 1, ssn: 'ABC123' }),
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { file_name: 'verified.png' });
    assert.deepEqual(calls, [[1, 'ABC123']]);
  } finally {
    await stopServer(server);
  }
});
