import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { captureFailureScreenshots } from '../utils/errorScreenshots';

test('captures every open page in the configured diagnostic directory', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'scoopy-error-screenshots-'));
  const previousDirectory = process.env.ERROR_SCREENSHOT_DIR;
  process.env.ERROR_SCREENSHOT_DIR = directory;

  try {
    const context = {
      pages: () => [
        {
          screenshot: async ({ path: filePath }: { path: string }) => {
            await fs.writeFile(filePath, 'first page');
            return Buffer.from('first page');
          },
        },
        {
          screenshot: async ({ path: filePath }: { path: string }) => {
            await fs.writeFile(filePath, 'second page');
            return Buffer.from('second page');
          },
        },
      ],
    };

    const savedPaths = await captureFailureScreenshots(context, {
      source: 'scraper',
      providerId: 4,
      productId: 'private-product-id',
      attempt: 2,
    });

    assert.equal(savedPaths.length, 2);
    assert.match(path.basename(savedPaths[0]), /^scraper-provider-4-page-1-attempt-2-/);
    assert.match(path.basename(savedPaths[1]), /^scraper-provider-4-page-2-attempt-2-/);
    assert.equal(await fs.readFile(savedPaths[0], 'utf8'), 'first page');
    assert.equal(await fs.readFile(savedPaths[1], 'utf8'), 'second page');
    assert.equal(savedPaths.some((filePath) => filePath.includes('private-product-id')), false);
  } finally {
    if (previousDirectory === undefined) {
      delete process.env.ERROR_SCREENSHOT_DIR;
    } else {
      process.env.ERROR_SCREENSHOT_DIR = previousDirectory;
    }
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('returns no screenshot paths when there are no open pages', async () => {
  assert.deepEqual(
    await captureFailureScreenshots({ pages: () => [] }, {
      source: 'verifier',
      providerId: 4,
      productId: 'test-product',
    }),
    [],
  );
});
