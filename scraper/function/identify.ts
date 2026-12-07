import { chromium } from '@playwright/test';
import type { Browser, BrowserContext } from '@playwright/test';
import { isAllowedIdentifierRequestUrl, isAllowedProductUrl } from './identifierNetworkPolicy';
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

function identifierTimeoutMs(): number {
  return Number(process.env.IDENTIFIER_TIMEOUT_MS ?? process.env.VERIFIER_TIMEOUT_MS ?? 25000);
}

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

async function withDeadline<T>(
  promise: Promise<T>,
  deadlineAt: number,
  onTimeout?: () => void,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => {
        try {
          onTimeout?.();
        } catch (error) {
          logger.error(
            { event: IDENTIFIER_LOG_EVENT.BROWSER_CLOSE_FAILED, error: normalizeLogError(error) },
            'Could not stop identifier browser at its deadline',
          );
        }
        reject(new ProductIdentifierError('identifier_timeout'));
      },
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
 * Extracts a product identifier after validating the URL again at the browser boundary.
 */
export async function extractProductIdentifier(
  providerId: number,
  productUrl: string,
): Promise<IdentifiedProductVariant[]> {
  let browser: Browser | undefined;
  let browserClosePromise: Promise<void> | undefined;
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

  const closeBrowser = (): Promise<void> => {
    if (!browser) return Promise.resolve();
    browserClosePromise ??= browser.close().catch((error) => {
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
    });
    return browserClosePromise;
  };
  const stopBrowserAtDeadline = () => {
    extractionFailed = true;
    void closeBrowser().catch(() => undefined);
  };

  await cleanupExpiredErrorScreenshots();
  try {
    const deadlineAt = Date.now() + identifierTimeoutMs();
    const egressProxyUrl = process.env.IDENTIFIER_EGRESS_PROXY_URL;
    if (!isAllowedProductUrl(providerId, productUrl) || !egressProxyUrl) {
      throw new ProductIdentifierError('identifier_failed');
    }

    logger.info(
      { event: IDENTIFIER_LOG_EVENT.IDENTIFICATION_STARTED, provider_id: providerId },
      'Starting product identifier extraction',
    );

    const launchPromise = chromium.launch({
      headless: false,
      args: [
        '--disable-blink-features=AutomationControlled',
        '--disable-extensions',
        '--disable-quic',
        '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
      ],
      proxy: {
        server: egressProxyUrl,
        bypass: '<-loopback>',
      },
      timeout: remainingMs(deadlineAt),
    });
    try {
      browser = await withDeadline(launchPromise, deadlineAt);
    } catch (error) {
      if (error instanceof ProductIdentifierError && error.code === 'identifier_timeout') {
        void launchPromise
          .then((lateBrowser) => lateBrowser.close().catch((closeError) => {
            logger.error(
              {
                event: IDENTIFIER_LOG_EVENT.BROWSER_CLOSE_FAILED,
                provider_id: providerId,
                error: sanitizedError(closeError, logProductUrl),
              },
              'Could not close identifier browser launched after its deadline',
            );
          }))
          .catch((launchError) => {
            logger.error(
              {
                event: IDENTIFIER_LOG_EVENT.IDENTIFICATION_FAILED,
                provider_id: providerId,
                error: sanitizedError(launchError, logProductUrl),
              },
              'Identifier browser launch failed after its deadline',
            );
          });
      }
      throw error;
    }

    context = await withDeadline(
      browser.newContext({
        serviceWorkers: 'block',
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        extraHTTPHeaders: {
          'Accept-Language': 'es-ES,es;q=0.9',
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        },
      }),
      deadlineAt,
      stopBrowserAtDeadline,
    );
    await withDeadline(
      context.route('**/*', async (route) => {
        const request = route.request();
        let isMainFrameNavigation = false;
        if (request.isNavigationRequest()) {
          try {
            isMainFrameNavigation = request.frame().parentFrame() === null;
          } catch {
            await route.abort('blockedbyclient');
            return;
          }
        }

        if (!isAllowedIdentifierRequestUrl(
          request.url(),
          providerId,
          isMainFrameNavigation,
        )) {
          await route.abort('blockedbyclient');
          return;
        }
        await route.continue();
      }),
      deadlineAt,
      stopBrowserAtDeadline,
    );
    await withDeadline(
      context.addInitScript(() => {
        Object.defineProperty(navigator, 'webdriver', {
          get: () => false,
        });
      }),
      deadlineAt,
      stopBrowserAtDeadline,
    );

    const extractedVariants = await withDeadline(
      identifiers[providerId]({ context, productUrl }),
      deadlineAt,
      stopBrowserAtDeadline,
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
    if (!(error instanceof ProductIdentifierError && error.code === 'identifier_timeout')) {
      await captureIdentifierFailure(error);
    }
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
      await closeBrowser();
    }
  }
}
