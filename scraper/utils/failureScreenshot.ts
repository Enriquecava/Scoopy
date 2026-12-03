import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { BrowserContext } from '@playwright/test';
import { LOG_EVENT, VERIFIER_LOG_EVENT, logger, normalizeLogError } from './logger';

export function parsePositiveTimeoutMs(
  variableName: string,
  fallback: number,
  event: string,
): number {
  const rawValue = process.env[variableName];
  if (rawValue === undefined) {
    return fallback;
  }

  const parsedValue = Number(rawValue);
  if (Number.isFinite(parsedValue) && parsedValue > 0) {
    return parsedValue;
  }

  logger.warn(
    {
      event,
      variable: variableName,
      value: rawValue,
      fallback,
    },
    'Invalid timeout configuration; using the fallback value',
  );
  return fallback;
}

const SCREENSHOT_TIMEOUT_MS = parsePositiveTimeoutMs(
  'SCREENSHOT_TIMEOUT_MS',
  2000,
  LOG_EVENT.INVALID_TIMEOUT_CONFIG,
);

type FailureScreenshotInput = {
  context: BrowserContext;
  kind: 'scraper' | 'verifier';
  providerId: number;
  productId: string;
  attempt?: number;
};

export function getScreenshotDirectory(): string {
  if (process.env.SCREENSHOT_DIR) {
    return path.resolve(process.env.SCREENSHOT_DIR);
  }

  const workingDirectory = process.cwd();
  return path.basename(workingDirectory) === 'scraper'
    ? path.resolve(workingDirectory, 'tmp', 'screenshot')
    : path.resolve(workingDirectory, 'scraper', 'tmp', 'screenshot');
}

export async function ensureScreenshotDirectory(): Promise<string> {
  const screenshotDir = getScreenshotDirectory();
  await fs.mkdir(screenshotDir, { recursive: true });
  return screenshotDir;
}

export async function captureFailureScreenshot({
  context,
  kind,
  providerId,
  productId,
  attempt,
}: FailureScreenshotInput): Promise<string | undefined> {
  const event = kind === 'scraper'
    ? LOG_EVENT.FAILURE_SCREENSHOT_FAILED
    : VERIFIER_LOG_EVENT.FAILURE_SCREENSHOT_FAILED;
  const savedEvent = kind === 'scraper'
    ? LOG_EVENT.FAILURE_SCREENSHOT_SAVED
    : VERIFIER_LOG_EVENT.FAILURE_SCREENSHOT_SAVED;
  const fileName = `${crypto.randomUUID()}.png`;

  try {
    const pages = context.pages();
    const page = pages[pages.length - 1];

    if (!page || page.isClosed()) {
      logger.warn(
        { event, kind, provider_id: providerId, product_id: productId, attempt },
        'Could not capture failure screenshot because no page is open',
      );
      return undefined;
    }

    const screenshotDir = await ensureScreenshotDirectory();
    const filePath = path.join(screenshotDir, fileName);
    await page.screenshot({
      path: filePath,
      fullPage: false,
      timeout: SCREENSHOT_TIMEOUT_MS,
    });
    logger.info(
      {
        event: savedEvent,
        kind,
        provider_id: providerId,
        product_id: productId,
        attempt,
        screenshot_file: fileName,
        screenshot_path: filePath,
      },
      'Failure screenshot saved',
    );
    return fileName;
  } catch (error) {
    logger.error(
      {
        event,
        kind,
        provider_id: providerId,
        product_id: productId,
        attempt,
        screenshot_file: fileName,
        error: normalizeLogError(error),
      },
      'Failed to capture failure screenshot',
    );
    return undefined;
  }
}
