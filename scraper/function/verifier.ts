import { logger, normalizeLogError, VERIFIER_LOG_EVENT } from '../utils/logger';
import {
  AMAZON_PROVIDER_ID,
  CARREFOUR_PROVIDER_ID,
  DRUNI_PROVIDER_ID,
  EL_CORTE_INGLES_PROVIDER_ID,
  PRIMOR_PROVIDER_ID,
} from '../utils/providers';
import { chromium } from '@playwright/test';
import type { Browser, BrowserContext } from '@playwright/test';
import { VerifierFn } from '../utils/types';
import { getProviderUrl } from './postgres';
import { amazonVerifier } from '../verifier/amazon';
import { carrefourVerifier } from '../verifier/carrefour';
import { druniVerifier } from '../verifier/druni';
import { elCorteInglesVerifier } from '../verifier/elCorteIngles';
import { primorVerifier } from '../verifier/primor';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  captureFailureScreenshot,
  ensureScreenshotDirectory,
  parsePositiveTimeoutMs,
} from '../utils/failureScreenshot';

const verifie: Record<number, VerifierFn> = {
  [AMAZON_PROVIDER_ID]: amazonVerifier,
  [CARREFOUR_PROVIDER_ID]:carrefourVerifier,
  [DRUNI_PROVIDER_ID]:druniVerifier,
  [EL_CORTE_INGLES_PROVIDER_ID]: elCorteInglesVerifier,
  [PRIMOR_PROVIDER_ID]: primorVerifier,
};

const VERIFIER_TIMEOUT_MS = parsePositiveTimeoutMs(
  'VERIFIER_TIMEOUT_MS',
  22000,
  VERIFIER_LOG_EVENT.INVALID_TIMEOUT_CONFIG,
);
const BROWSER_CLOSE_TIMEOUT_MS = 1000;

function remainingMs(deadlineAt: number): number {
  return Math.max(0, deadlineAt - Date.now());
}

async function withDeadline<T>(
  promise: Promise<T>,
  deadlineAt: number,
  onTimeout?: () => Promise<void>,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      const cleanup = onTimeout ? onTimeout() : Promise.resolve();
      cleanup
        .catch((error) => {
          logger.error(
            {
              event: VERIFIER_LOG_EVENT.FAILURE_SCREENSHOT_FAILED,
              error: normalizeLogError(error),
            },
            'Failed to capture verifier timeout screenshot',
          );
        })
        .finally(() => reject(new Error('Verification timed out')));
    }, remainingMs(deadlineAt));

    promise.then(
      (value) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export async function verifyProductExist(
  provider_id: number,
  ssn: string,
): Promise<string> {
  if (!ssn || ssn.trim() === '') {
    logger.warn(
      { event: VERIFIER_LOG_EVENT.INVALID_PRODUCT_INPUT, ssn, provider_id },
      'SSN is required',
    );
    throw new Error('SSN is required');
  }
  const verifier = verifie[provider_id];
  if (!verifier) {
    logger.error(
      { event: VERIFIER_LOG_EVENT.UNSUPPORTED_PROVIDER, provider_id, ssn },
      'Unsupported provider requested',
    );
    throw new Error(`Unsupported provider_id: ${provider_id}`);
  }

  let browser: Browser | undefined;
  let context: BrowserContext | undefined;
  let failureScreenshotAttempted = false;
  let failureScreenshotFile: string | undefined;
  let browserClosePromise: Promise<void> | undefined;
  const deadlineAt = Date.now() + VERIFIER_TIMEOUT_MS;

  const startBrowserClose = (): Promise<void> => {
    if (!browser) {
      return Promise.resolve();
    }

    browserClosePromise ??= browser.close().catch((error) => {
      logger.warn(
        {
          event: VERIFIER_LOG_EVENT.BROWSER_CLOSE_FAILED,
          provider_id,
          ssn,
          error: normalizeLogError(error),
        },
        'Failed to close verifier browser',
      );
    });
    return browserClosePromise;
  };

  const closeBrowserWithinBudget = async (): Promise<void> => {
    let timeout: NodeJS.Timeout;
    const closed = await Promise.race([
      startBrowserClose().then(() => true),
      new Promise<boolean>((resolve) => {
        timeout = setTimeout(() => resolve(false), BROWSER_CLOSE_TIMEOUT_MS);
      }),
    ]);
    clearTimeout(timeout!);

    if (!closed) {
      logger.warn(
        {
          event: VERIFIER_LOG_EVENT.BROWSER_CLOSE_TIMED_OUT,
          provider_id,
          ssn,
          timeout_ms: BROWSER_CLOSE_TIMEOUT_MS,
        },
        'Verifier browser did not close within its time budget',
      );
    }
  };

  const captureOnTimeout = async (): Promise<void> => {
    failureScreenshotAttempted = true;
    if (context) {
      failureScreenshotFile = await captureFailureScreenshot({
        context,
        kind: 'verifier',
        providerId: provider_id,
        productId: ssn,
      });
    }
    await closeBrowserWithinBudget();
  };

  try {
    browser = await withDeadline(
      chromium.launch({
        headless: false,
        args: [
          '--disable-blink-features=AutomationControlled',
          '--disable-extensions',
        ],
        timeout: remainingMs(deadlineAt),
      }),
      deadlineAt,
    );

    context = await withDeadline(
      browser.newContext({
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        extraHTTPHeaders: {
          'Accept-Language': 'es-ES,es;q=0.9',
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        },
      }),
      deadlineAt,
    );
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', {
        get: () => false,
      });
    });

    let url: string | null = null;
    try {
      url = await withDeadline(getProviderUrl(provider_id), deadlineAt, captureOnTimeout);
    } catch (error) {
      logger.error(
        {
          event: VERIFIER_LOG_EVENT.FAILED_TO_GET_PROVIDER_URL,
          provider_id,
          ssn,
          error,
        },
        'Failed to get provider URL',
      );
      throw error;
    }

    const result = await withDeadline(
      verifier({ context, productId: ssn, url }),
      deadlineAt,
      captureOnTimeout,
    );

    // SCREENSHOT_DIR lets the containerized verifier server write to a path
    // shared (via a Docker volume) with the Rails API that serves the file.
    const screenshotDir = await ensureScreenshotDirectory();

    const fileName = `${crypto.randomUUID()}.png`;
    const filePath = path.join(screenshotDir, fileName);
    await fs.writeFile(filePath, result);

    return fileName;
  } catch (error) {
    if (!failureScreenshotAttempted && context) {
      failureScreenshotFile = await captureFailureScreenshot({
        context,
        kind: 'verifier',
        providerId: provider_id,
        productId: ssn,
      });
    }
    logger.error(
      {
        event: VERIFIER_LOG_EVENT.VERIFICATION_FAILED,
        provider_id,
        ssn,
        screenshot_file: failureScreenshotFile,
        error: normalizeLogError(error),
      },
      'Verification failed',
    );
    throw error;
  } finally {
    if (browser && !browserClosePromise) {
      await closeBrowserWithinBudget();
    }
  }
}

