import type { Page, Route } from '@playwright/test';
import {
  IDENTIFIER_LOG_EVENT,
  logger,
  normalizeLogError,
} from '../utils/logger';
import type { IdentifierFn, ProductVariant } from '../utils/types';

const PRIMOR_FEED_TIMEOUT_MS = 25_000;
const PRIMOR_FEED_ROUTE_PATTERN = 'https://rcm.frizbit.com/feed/2X9p/**';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getStringValue(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return null;
  }

  return String(value).trim() || null;
}

function normalizeUrl(value: string): string | null {
  try {
    return new URL(value).href;
  } catch {
    return null;
  }
}

function matchesProductUrl(candidateUrl: string, requestedUrl: string): boolean {
  try {
    const candidate = new URL(candidateUrl);
    const requested = new URL(requestedUrl);
    return candidate.origin === requested.origin &&
      candidate.pathname === requested.pathname &&
      (!requested.search || candidate.search === requested.search) &&
      (!requested.hash || candidate.hash === requested.hash);
  } catch {
    return false;
  }
}

function getProductVariants(payload: unknown): ProductVariant[] {
  if (!isRecord(payload)) {
    throw new Error('Primor feed response is not a JSON object');
  }

  const productId = getStringValue(payload.product_id);
  if (!productId) {
    throw new Error('Primor feed response has no product_id');
  }

  const variants = new Map<string, ProductVariant>();
  const addVariant = (id: unknown, variation: unknown) => {
    const normalizedId = getStringValue(id);
    if (!normalizedId) {
      throw new Error('Primor feed variant has no product_id');
    }

    variants.set(normalizedId, {
      variante: getStringValue(variation),
      productId: normalizedId,
    });
  };

  addVariant(productId, payload.variation);

  const rawVariations = payload.variations;
  if (rawVariations !== undefined) {
    if (!Array.isArray(rawVariations)) {
      throw new Error('Primor feed variations field is not an array');
    }

    for (const variant of rawVariations) {
      if (!isRecord(variant)) {
        throw new Error('Primor feed contains an invalid variant');
      }
      addVariant(variant.product_id, variant.variation);
    }
  }

  const productVariants = Array.from(variants.values());
  return productVariants.length === 1
    ? [{ ...productVariants[0], variante: null }]
    : productVariants;
}

type PrimorFeedWaiter = {
  result: Promise<ProductVariant[]>;
  cancel: (error: unknown) => void;
};

async function waitForMatchingFeed(
  page: Page,
  productUrl: string,
): Promise<PrimorFeedWaiter> {
  const requestedUrl = normalizeUrl(productUrl);
  if (!requestedUrl) {
    throw new Error('Could not normalize the requested Primor product URL');
  }

  let resolveResult!: (variants: ProductVariant[]) => void;
  let rejectResult!: (error: unknown) => void;
  let settled = false;
  // The callback assigns the timer after the route is registered.
  // eslint-disable-next-line prefer-const
  let timeout: NodeJS.Timeout | undefined;
  const result = new Promise<ProductVariant[]>((resolve, reject) => {
    resolveResult = resolve;
    rejectResult = reject;
  });

  const finish = (error: unknown, variants?: ProductVariant[]) => {
    if (settled) {
      return;
    }

    settled = true;
    if (timeout) {
      clearTimeout(timeout);
    }
    if (error) {
      rejectResult(error);
    } else {
      resolveResult(variants ?? []);
    }
  };

  const handleFeedRoute = async (route: Route): Promise<void> => {
    if (settled) {
      await route.continue();
      return;
    }

    const request = route.request();
    try {
      await route.continue();
    } catch (error) {
      finish(error);
      return;
    }

    let payload: unknown;
    try {
      const response = await request.response();
      if (!response) {
        return;
      }
      payload = await response.json();
    } catch (error) {
      logger.warn(
        {
          event: IDENTIFIER_LOG_EVENT.PROVIDER_DATA_PARSE_FAILED,
          provider: 'primor',
          error: normalizeLogError(error),
        },
        'Could not parse Primor feed response',
      );
      return;
    }

    if (!isRecord(payload) || typeof payload.product_url !== 'string') {
      return;
    }
    if (!matchesProductUrl(payload.product_url, requestedUrl)) {
      return;
    }

    try {
      finish(null, getProductVariants(payload));
    } catch (error) {
      finish(error);
    }
  };

  await page.route(PRIMOR_FEED_ROUTE_PATTERN, handleFeedRoute);
  timeout = setTimeout(
    () => finish(new Error('Timed out waiting for a matching Primor feed response')),
    PRIMOR_FEED_TIMEOUT_MS,
  );

  return {
    result,
    cancel: finish,
  };
}

export const primorIdentifier: IdentifierFn = async ({ context, productUrl }) => {
  try {
    logger.info(
      { event: IDENTIFIER_LOG_EVENT.IDENTIFICATION_STARTED, provider: 'primor' },
      'Starting Primor product identifier extraction',
    );

    const page = await context.newPage();
    const feedWaiter = await waitForMatchingFeed(page, productUrl);
    let variants: ProductVariant[];
    try {
      const [, matchedVariants] = await Promise.all([
        page.goto(productUrl, { waitUntil: 'domcontentloaded' }),
        feedWaiter.result,
      ]);
      variants = matchedVariants;
    } catch (error) {
      feedWaiter.cancel(error);
      throw error;
    }

    logger.info(
      {
        event: IDENTIFIER_LOG_EVENT.IDENTIFIER_EXTRACTED,
        provider: 'primor',
        variant_count: variants.length,
      },
      'Primor product identifiers extracted',
    );

    return variants;
  } catch (error) {
    logger.error(
      {
        event: IDENTIFIER_LOG_EVENT.IDENTIFICATION_FAILED,
        provider: 'primor',
        error: normalizeLogError(error),
      },
      'Primor product identifier extraction failed',
    );
    throw error;
  }
};
