import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BrowserContext, Page } from '@playwright/test';
import { elCorteInglesIdentifier } from '../../identifier/elCorteIngles';

const COMPOSITION_BUTTON_SELECTOR = '#extra-info-composition-button';
const COMPOSITION_EAN_SELECTOR =
  '#modal > div > div > div > div > div > div.block__container > div.block__container.block__container--fit > div:nth-child(3)';

function mockContext(compositionText: string): BrowserContext {
  const page = {
    goto: async () => {},
    locator: (selector: string) => {
      if (selector === '#onetrust-reject-all-handler') {
        return { click: async () => {} };
      }
      if (selector === COMPOSITION_BUTTON_SELECTOR) {
        return { click: async () => {} };
      }
      if (selector === COMPOSITION_EAN_SELECTOR) {
        return { innerText: async () => compositionText };
      }
      throw new Error(`Unexpected selector: ${selector}`);
    },
  };

  return {
    newPage: async () => page as unknown as Page,
  } as unknown as BrowserContext;
}

test('extracts the EAN from the composition modal with no variant', async () => {
  const variants = await elCorteInglesIdentifier({
    context: mockContext('EAN: 8806099347642'),
    productUrl: 'https://www.elcorteingles.es/producto',
  });

  assert.deepEqual(variants, [
    { variante: null, productId: '8806099347642' },
  ]);
});

test('returns no identifier when the composition text has no EAN', async () => {
  const variants = await elCorteInglesIdentifier({
    context: mockContext('Composición: producto'),
    productUrl: 'https://www.elcorteingles.es/producto',
  });

  assert.deepEqual(variants, []);
});
