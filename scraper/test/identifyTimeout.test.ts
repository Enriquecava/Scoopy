import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { chromium } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import {
  extractProductIdentifier,
  ProductIdentifierError,
} from '../function/identify';

function setIdentifierEnvironment(timeout: string) {
  const previousTimeout = process.env.IDENTIFIER_TIMEOUT_MS;
  const previousProxy = process.env.IDENTIFIER_EGRESS_PROXY_URL;
  process.env.IDENTIFIER_TIMEOUT_MS = timeout;
  process.env.IDENTIFIER_EGRESS_PROXY_URL = 'http://proxy.test:3128';

  return () => {
    if (previousTimeout === undefined) delete process.env.IDENTIFIER_TIMEOUT_MS;
    else process.env.IDENTIFIER_TIMEOUT_MS = previousTimeout;
    if (previousProxy === undefined) delete process.env.IDENTIFIER_EGRESS_PROXY_URL;
    else process.env.IDENTIFIER_EGRESS_PROXY_URL = previousProxy;
  };
}

test('closes a browser that finishes launching after the identifier deadline', async () => {
  const restoreEnvironment = setIdentifierEnvironment('10');
  let browserCloseCount = 0;
  const lateBrowser = {
    close: async () => { browserCloseCount += 1; },
  } as unknown as Browser;
  const launch = mock.method(
    chromium,
    'launch',
    () => new Promise<Browser>((resolve) => setTimeout(() => resolve(lateBrowser), 40)),
  );

  try {
    await assert.rejects(
      extractProductIdentifier(1, 'https://www.amazon.es/dp/ABC123'),
      (error: unknown) => error instanceof ProductIdentifierError &&
        error.code === 'identifier_timeout',
    );
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(browserCloseCount, 1);
  } finally {
    launch.mock.restore();
    restoreEnvironment();
  }
});

test('closes the browser when navigation exceeds the identifier deadline', async () => {
  const restoreEnvironment = setIdentifierEnvironment('20');
  let browserCloseCount = 0;
  const page = {
    goto: () => new Promise<void>(() => undefined),
  } as unknown as Page;
  const context = {
    route: async () => undefined,
    addInitScript: async () => undefined,
    newPage: async () => page,
  } as unknown as BrowserContext;
  const browser = {
    newContext: async () => context,
    close: async () => { browserCloseCount += 1; },
  } as unknown as Browser;
  const launch = mock.method(chromium, 'launch', async () => browser);

  try {
    await assert.rejects(
      extractProductIdentifier(1, 'https://www.amazon.es/dp/ABC123'),
      (error: unknown) => error instanceof ProductIdentifierError &&
        error.code === 'identifier_timeout',
    );
    assert.equal(browserCloseCount, 1);
  } finally {
    launch.mock.restore();
    restoreEnvironment();
  }
});
