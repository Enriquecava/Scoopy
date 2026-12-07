import type { Page } from '@playwright/test';
import { CookiesPage } from '../page/druni/cookiesPage';
import {
  IDENTIFIER_LOG_EVENT,
  logger,
  normalizeLogError,
} from '../utils/logger';
import type { IdentifierFn, ProductVariant } from '../utils/types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasSchemaType(product: Record<string, unknown>, schemaType: string): boolean {
  const type = product['@type'];
  return type === schemaType || (Array.isArray(type) && type.includes(schemaType));
}

function getStringValue(value: unknown): string | null {
  if (typeof value === 'string' || typeof value === 'number') {
    return String(value).trim() || null;
  }
  return null;
}

function getVariantLabel(value: unknown): string | null {
  const directValue = getStringValue(value);
  if (directValue) {
    return directValue;
  }

  if (isRecord(value) && value.value !== undefined) {
    const quantity = getStringValue(value.value);
    const unit = getStringValue(value.unitText ?? value.unitCode);
    return quantity ? [quantity, unit].filter(Boolean).join(' ') : null;
  }

  return null;
}

function addProductVariant(
  product: Record<string, unknown>,
  variants: Map<string, ProductVariant>,
): void {
  const productId = getStringValue(product.sku);
  if (!productId) {
    return;
  }

  variants.set(productId, {
    variante: getVariantLabel(product.size),
    productId,
  });
}

function findProductVariants(
  value: unknown,
  variants: Map<string, ProductVariant>,
): void {
  if (Array.isArray(value)) {
    value.forEach((item) => findProductVariants(item, variants));
    return;
  }
  if (!isRecord(value)) {
    return;
  }

  if (hasSchemaType(value, 'ProductGroup')) {
    const groupVariants = Array.isArray(value.hasVariant)
      ? value.hasVariant
      : [value.hasVariant];
    groupVariants.forEach((variant) => {
      if (isRecord(variant)) {
        addProductVariant(variant, variants);
      }
    });
    return;
  }

  if (hasSchemaType(value, 'Product')) {
    addProductVariant(value, variants);
    return;
  }

  Object.values(value).forEach((item) => findProductVariants(item, variants));
}

async function getProductVariants(page: Page): Promise<ProductVariant[]> {
  const structuredData = await page
    .locator('script[type="application/ld+json"]')
    .allTextContents();
  const variants = new Map<string, ProductVariant>();

  for (const script of structuredData) {
    try {
      findProductVariants(JSON.parse(script), variants);
    } catch (error) {
      logger.warn(
        {
          event: IDENTIFIER_LOG_EVENT.PROVIDER_DATA_PARSE_FAILED,
          provider: 'druni',
          error: normalizeLogError(error),
        },
        'Could not parse Druni product structured data',
      );
    }
  }

  return Array.from(variants.values());
}

export const druniIdentifier: IdentifierFn = async ({ context, productUrl }) => {
  try {
    logger.info(
      { event: IDENTIFIER_LOG_EVENT.IDENTIFICATION_STARTED, provider: 'druni' },
      'Starting Druni product identifier extraction',
    );

    const page = await context.newPage();
    await page.goto(productUrl);
    await new CookiesPage(page).clickRejectButton();

    const variants = await getProductVariants(page);
    if (variants.length === 0) {
      logger.warn(
        { event: IDENTIFIER_LOG_EVENT.IDENTIFIER_NOT_FOUND, provider: 'druni' },
        'No Druni product identifiers found in structured data',
      );
      return variants;
    }

    logger.info(
      {
        event: IDENTIFIER_LOG_EVENT.IDENTIFIER_EXTRACTED,
        provider: 'druni',
        variant_count: variants.length,
      },
      'Druni product identifiers extracted',
    );

    return variants;
  } catch (error) {
    logger.error(
      {
        event: IDENTIFIER_LOG_EVENT.IDENTIFICATION_FAILED,
        provider: 'druni',
        error: normalizeLogError(error),
      },
      'Druni product identifier extraction failed',
    );
    throw error;
  }
};
