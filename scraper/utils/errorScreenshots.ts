import { BrowserContext } from '@playwright/test';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DEBUG_LOG_EVENT, logger, normalizeLogError } from './logger';

type ScreenshotSource = 'scraper' | 'verifier';

type FailureScreenshotContext = {
  pages(): Array<{
    screenshot(options: {
      path: string;
      fullPage: boolean;
      timeout: number;
    }): Promise<Buffer>;
  }>;
};

type FailureScreenshotMetadata = {
  source: ScreenshotSource;
  providerId: number;
  productId: string;
  attempt?: number;
};

function getScreenshotDirectory(): string {
  if (process.env.ERROR_SCREENSHOT_DIR) {
    return path.resolve(process.env.ERROR_SCREENSHOT_DIR);
  }

  const projectRoot = path.basename(process.cwd()) === 'scraper'
    ? process.cwd()
    : path.resolve(process.cwd(), 'scraper');
  return path.join(projectRoot, 'tmp', 'error-screenshots');
}

export async function captureFailureScreenshots(
  context: FailureScreenshotContext | BrowserContext,
  metadata: FailureScreenshotMetadata,
): Promise<string[]> {
  const pages = context.pages();
  if (pages.length === 0) {
    logger.warn({
      event: DEBUG_LOG_EVENT.SCREENSHOT_UNAVAILABLE,
      source: metadata.source,
      provider_id: metadata.providerId,
      product_id: metadata.productId,
      attempt: metadata.attempt,
    }, 'No open browser pages available for failure screenshot');
    return [];
  }

  const screenshotDir = getScreenshotDirectory();
  await fs.mkdir(screenshotDir, { recursive: true });

  const savedPaths: string[] = [];
  for (const [index, page] of pages.entries()) {
    const fileName = [
      metadata.source,
      `provider-${metadata.providerId}`,
      `page-${index + 1}`,
      metadata.attempt === undefined ? undefined : `attempt-${metadata.attempt}`,
      `${Date.now()}-${crypto.randomUUID()}.png`,
    ].filter(Boolean).join('-');
    const filePath = path.join(screenshotDir, fileName);

    try {
      await page.screenshot({ path: filePath, fullPage: true, timeout: 5000 });
      savedPaths.push(filePath);
    } catch (error) {
      logger.warn({
        event: DEBUG_LOG_EVENT.SCREENSHOT_FAILED,
        source: metadata.source,
        provider_id: metadata.providerId,
        product_id: metadata.productId,
        attempt: metadata.attempt,
        error: normalizeLogError(error),
      }, 'Failed to capture browser page after failure');
    }
  }

  if (savedPaths.length > 0) {
    logger.info({
      event: DEBUG_LOG_EVENT.SCREENSHOT_SAVED,
      source: metadata.source,
      provider_id: metadata.providerId,
      product_id: metadata.productId,
      attempt: metadata.attempt,
      paths: savedPaths,
    }, 'Failure screenshots saved');
  }

  return savedPaths;
}
