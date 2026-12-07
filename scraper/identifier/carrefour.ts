import type { Page } from '@playwright/test';
import {
  IDENTIFIER_LOG_EVENT,
  logger,
  normalizeLogError,
} from '../utils/logger';
import type { IdentifierFn, ProductVariant } from '../utils/types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isProduct(value: Record<string, unknown>): boolean {
  const type = value['@type'];
  return type === 'Product' || (Array.isArray(type) && type.includes('Product'));
}

function getStringValue(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return null;
  }

  return String(value).trim() || null;
}

function findProductSku(value: unknown): string | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const sku = findProductSku(item);
      if (sku) {
        return sku;
      }
    }
    return null;
  }

  if (!isRecord(value)) {
    return null;
  }

  if (isProduct(value)) {
    return getStringValue(value.sku);
  }

  for (const item of Object.values(value)) {
    const sku = findProductSku(item);
    if (sku) {
      return sku;
    }
  }

  return null;
}

async function getProductVariant(page: Page): Promise<ProductVariant | null> {
  const structuredData = await page
    .locator('script[type="application/ld+json"]')
    .allTextContents();

  for (const script of structuredData) {
    try {
      const productId = findProductSku(JSON.parse(script));
      if (productId) {
        return { variante: null, productId };
      }
    } catch (error) {
      logger.warn(
        {
          event: IDENTIFIER_LOG_EVENT.PROVIDER_DATA_PARSE_FAILED,
          provider: 'carrefour',
          error: normalizeLogError(error),
        },
        'Could not parse Carrefour product structured data',
      );
    }
  }

  return null;
}

export const carrefourIdentifier: IdentifierFn = async ({ context, productUrl }) => {
  try {
    logger.info(
      { event: IDENTIFIER_LOG_EVENT.IDENTIFICATION_STARTED, provider: 'carrefour' },
      'Starting Carrefour product identifier extraction',
    );

    const page = await context.newPage();
    await page.goto(productUrl);

    const productVariant = await getProductVariant(page);
    if (!productVariant) {
      logger.warn(
        { event: IDENTIFIER_LOG_EVENT.IDENTIFIER_NOT_FOUND, provider: 'carrefour' },
        'No Carrefour product SKU found in structured data',
      );
      return [];
    }

    logger.info(
      {
        event: IDENTIFIER_LOG_EVENT.IDENTIFIER_EXTRACTED,
        provider: 'carrefour',
        variant_count: 1,
      },
      'Carrefour product identifier extracted',
    );

    return [productVariant];
  } catch (error) {
    logger.error(
      {
        event: IDENTIFIER_LOG_EVENT.IDENTIFICATION_FAILED,
        provider: 'carrefour',
        error: normalizeLogError(error),
      },
      'Carrefour product identifier extraction failed',
    );
    throw error;
  }
};
