import { BrowserContext } from '@playwright/test';
import crypto from 'node:crypto';
import type { Dirent } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DEBUG_LOG_EVENT, logger, normalizeLogError } from './logger';

type ScreenshotSource = 'scraper' | 'verifier' | 'identifier';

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
  failureError?: unknown;
};

const ERROR_SCREENSHOT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
const ERROR_SCREENSHOT_FILE_NAME = /^(?:scraper|verifier|identifier)-provider-\d+-page-\d+(?:-attempt-\d+)?-\d+-[0-9a-f-]{36}\.png$/i;
let lastCleanupAt = 0;

function getScreenshotDirectory(): string {
  if (process.env.ERROR_SCREENSHOT_DIR) {
    return path.resolve(process.env.ERROR_SCREENSHOT_DIR);
  }

  const projectRoot = path.basename(process.cwd()) === 'scraper'
    ? process.cwd()
    : path.resolve(process.cwd(), 'scraper');
  return path.join(projectRoot, 'tmp', 'error-screenshots');
}

function isFileNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

function summarizeFailure(error: unknown): { name: string; message: string } {
  if (error instanceof Error) {
    return { name: error.name, message: error.message };
  }
  return { name: 'UnknownError', message: String(error) };
}

export async function cleanupExpiredErrorScreenshots(): Promise<void> {
  const now = Date.now();
  if (now - lastCleanupAt < CLEANUP_INTERVAL_MS) {
    return;
  }

  const screenshotDir = getScreenshotDirectory();
  let entries: Dirent<string>[];
  try {
    entries = await fs.readdir(screenshotDir, { withFileTypes: true });
  } catch (error) {
    if (isFileNotFound(error)) {
      lastCleanupAt = now;
      return;
    }

    logger.error({
      event: DEBUG_LOG_EVENT.SCREENSHOT_CLEANUP_FAILED,
      path: screenshotDir,
      error: normalizeLogError(error),
    }, 'Failed to read diagnostic screenshot directory');
    return;
  }

  const expiredBefore = now - ERROR_SCREENSHOT_TTL_MS;
  let deletedCount = 0;

  for (const entry of entries) {
    if (!entry.isFile() || !ERROR_SCREENSHOT_FILE_NAME.test(entry.name)) {
      continue;
    }

    const filePath = path.join(screenshotDir, entry.name);
    try {
      const file = await fs.stat(filePath);
      if (file.mtimeMs < expiredBefore) {
        await fs.unlink(filePath);
        deletedCount += 1;
      }
    } catch (error) {
      if (isFileNotFound(error)) {
        continue;
      }

      logger.error({
        event: DEBUG_LOG_EVENT.SCREENSHOT_CLEANUP_FAILED,
        path: filePath,
        error: normalizeLogError(error),
      }, 'Failed to remove expired diagnostic screenshot');
      return;
    }
  }

  lastCleanupAt = now;
  logger.info({
    event: DEBUG_LOG_EVENT.SCREENSHOT_CLEANUP_COMPLETED,
    path: screenshotDir,
    deleted_count: deletedCount,
  }, 'Expired diagnostic screenshots cleaned up');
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
      failure_error: metadata.failureError === undefined
        ? undefined
        : summarizeFailure(metadata.failureError),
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
        failure_error: metadata.failureError === undefined
          ? undefined
          : summarizeFailure(metadata.failureError),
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
      file_names: savedPaths.map((savedPath) => path.basename(savedPath)),
      failure_error: metadata.failureError === undefined
        ? undefined
        : summarizeFailure(metadata.failureError),
    }, 'Failure screenshots saved');
  }

  return savedPaths;
}
