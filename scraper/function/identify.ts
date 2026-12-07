import { chromium } from '@playwright/test';
import type { Browser, BrowserContext } from '@playwright/test';
import {
  AMAZON_PROVIDER_ID,
  CARREFOUR_PROVIDER_ID,
  DRUNI_PROVIDER_ID,
  EL_CORTE_INGLES_PROVIDER_ID,
  PRIMOR_PROVIDER_ID,
} from '../utils/providers';
import { amazonIdentifier } from '../identifier/amazon';
import { carrefourIdentifier } from '../identifier/carrefour';
import { druniIdentifier } from '../identifier/druni';
import { elCorteInglesIdentifier } from '../identifier/elCorteIngles';
import { primorIdentifier } from '../identifier/primor';
import {
  DEBUG_LOG_EVENT,
  IDENTIFIER_LOG_EVENT,
  logger,
  normalizeLogError,
} from '../utils/logger';
import { captureFailureScreenshots, cleanupExpiredErrorScreenshots } from '../utils/errorScreenshots';
import type { IdentifiedProductVariant, IdentifierFn, ProductVariant } from '../utils/types';

const identifiers: Record<number, IdentifierFn> = {
  [AMAZON_PROVIDER_ID]: amazonIdentifier,
  [CARREFOUR_PROVIDER_ID]: carrefourIdentifier,
  [DRUNI_PROVIDER_ID]: druniIdentifier,
  [EL_CORTE_INGLES_PROVIDER_ID]: elCorteInglesIdentifier,
  [PRIMOR_PROVIDER_ID]: primorIdentifier,
};

const IDENTIFIER_TIMEOUT_MS = Number(
  process.env.IDENTIFIER_TIMEOUT_MS ?? process.env.VERIFIER_TIMEOUT_MS ?? 25000,
);

export type ProductIdentifierErrorCode =
  | 'identifier_not_found'
  | 'identifier_timeout'
  | 'identifier_failed';

export class ProductIdentifierError extends Error {
  constructor(public readonly code: ProductIdentifierErrorCode) {
    super(code);
    this.name = 'ProductIdentifierError';
  }
}

function remainingMs(deadlineAt: number): number {
  return Math.max(0, deadlineAt - Date.now());
}

async function withDeadline<T>(promise: Promise<T>, deadlineAt: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new ProductIdentifierError('identifier_timeout')),
      remainingMs(deadlineAt),
    );
  });

  try {
    return await Promise.race([promise, deadline]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function sanitizedError(error: unknown, productUrl: string): Record<string, unknown> {
  const details = normalizeLogError(error);
  if (productUrl !== '') {
    for (const field of ['message', 'stack']) {
      const value = details[field];
      if (typeof value === 'string') {
        details[field] = value.split(productUrl).join('[product_url]');
      }
    }
  }
  return details;
}

function isProductVariant(value: unknown): value is ProductVariant {
  return typeof value === 'object' &&
    value !== null &&
    'productId' in value &&
    typeof value.productId === 'string' &&
    'variante' in value &&
    (value.variante === null || typeof value.variante === 'string');
}

function normalizeProductVariants(value: unknown): IdentifiedProductVariant[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new ProductIdentifierError('identifier_not_found');
  }
  if (!value.every(isProductVariant)) {
    throw new ProductIdentifierError('identifier_failed');
  }

  const variants = value.map(({ variante, productId }) => ({
    variante: variante?.trim() || null,
    sku: productId.trim(),
  }));
  if (variants.some(({ sku }) => sku === '')) {
    throw new ProductIdentifierError('identifier_failed');
  }

  return variants;
}

/**
 * Extracts a product identifier. Provider and URL validation belongs to the API.
 * The provider module receives a Playwright context and the API-validated URL.
 */
export async function extractProductIdentifier(
  providerId: number,
  productUrl: string,
): Promise<IdentifiedProductVariant[]> {
  let browser: Browser | undefined;
  let context: BrowserContext | undefined;
  let extractionFailed = false;
  let failureScreenshotsCaptured = false;
  const logProductUrl = typeof productUrl === 'string' ? productUrl : '';
  const captureIdentifierFailure = async (failureError: unknown): Promise<void> => {
    if (!context || failureScreenshotsCaptured) {
      return;
    }

    failureScreenshotsCaptured = true;
    try {
      await captureFailureScreenshots(context, {
        source: 'identifier',
        providerId,
        productId: 'url-identification',
      });
    } catch (screenshotError) {
      logger.error(
        {
          event: DEBUG_LOG_EVENT.SCREENSHOT_FAILED,
          source: 'identifier',
          provider_id: providerId,
          failure_error: sanitizedError(failureError, logProductUrl),
          error: normalizeLogError(screenshotError),
        },
        'Could not save identifier failure screenshot',
      );
    }
  };

  await cleanupExpiredErrorScreenshots();
  try {
    const deadlineAt = Date.now() + IDENTIFIER_TIMEOUT_MS;

    logger.info(
      { event: IDENTIFIER_LOG_EVENT.IDENTIFICATION_STARTED, provider_id: providerId },
      'Starting product identifier extraction',
    );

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
    await withDeadline(
      context.addInitScript(() => {
        Object.defineProperty(navigator, 'webdriver', {
          get: () => false,
        });
      }),
      deadlineAt,
    );

    const extractedVariants = await withDeadline(
      identifiers[providerId]({ context, productUrl }),
      deadlineAt,
    );
    const variants = normalizeProductVariants(extractedVariants);
    logger.info(
      {
        event: IDENTIFIER_LOG_EVENT.IDENTIFIER_EXTRACTED,
        provider_id: providerId,
        variant_count: variants.length,
      },
      'Product identifiers extracted',
    );

    return variants;
  } catch (error) {
    extractionFailed = true;
    await captureIdentifierFailure(error);
    logger.error(
      {
        event: IDENTIFIER_LOG_EVENT.IDENTIFICATION_FAILED,
        provider_id: providerId,
        error: sanitizedError(error, logProductUrl),
      },
      'Product identifier extraction failed',
    );

    if (error instanceof ProductIdentifierError) {
      throw error;
    }

    throw new ProductIdentifierError('identifier_failed');
  } finally {
    if (browser) {
      try {
        await browser.close();
      } catch (error) {
        logger.error(
          {
            event: IDENTIFIER_LOG_EVENT.BROWSER_CLOSE_FAILED,
            provider_id: providerId,
            error: sanitizedError(error, logProductUrl),
          },
          'Could not close identifier browser',
        );
        if (!extractionFailed) {
          throw new ProductIdentifierError('identifier_failed');
        }
      }
    }
  }
}
