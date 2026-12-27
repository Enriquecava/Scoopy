import type { Locator, Page } from '@playwright/test';

type StructuredProduct = {
  name?: unknown;
  brand?: unknown;
  sku?: unknown;
  mpn?: unknown;
  hasVariant?: unknown;
  'gs1:productName'?: unknown;
  'gs1:brand'?: unknown;
  'gs1:brandName'?: unknown;
  'gs1:hasVariant'?: unknown;
  'gs1:gtin'?: unknown;
  '@type'?: unknown;
  '@graph'?: unknown;
};

function isProduct(value: unknown): value is StructuredProduct {
  if (!value || typeof value !== 'object') return false;
  const type = (value as StructuredProduct)['@type'];
  return type === 'Product' || type === 'ProductGroup' || type === 'gs1:Product' ||
    (typeof type === 'string' && type.endsWith(':Product')) ||
    (Array.isArray(type) && (type.includes('Product') || type.includes('ProductGroup')));
}

function structuredProducts(value: unknown): StructuredProduct[] {
  if (Array.isArray(value)) return value.flatMap(structuredProducts);
  if (!value || typeof value !== 'object') return [];

  const object = value as StructuredProduct;
  const products = isProduct(object) ? [object] : [];
  return [...products, ...structuredProducts(object['@graph'])];
}

function textValue(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() || null;
  if (value && typeof value === 'object' && 'name' in value) {
    return textValue((value as { name?: unknown }).name);
  }
  if (value && typeof value === 'object' && 'gs1:brandName' in value) {
    return textValue((value as { 'gs1:brandName'?: unknown })['gs1:brandName']);
  }
  return null;
}

export async function readPageText(page: Page, selectors: Array<string | Locator>): Promise<string | null> {
  for (const selector of selectors) {
    try {
      const locator = (typeof selector === 'string' ? page.locator(selector) : selector).first();
      await locator.waitFor({ state: 'visible', timeout: 1000 });
      const text = (await locator.innerText()).replace(/\s+/g, ' ').trim();
      if (text) return text;
    } catch {
      // Try the next provider selector when a page omits an optional field.
    }
  }
  return null;
}

export async function readStructuredProduct(
  page: Page,
  identifier?: string,
): Promise<{
  productName: string | null;
  brandName: string | null;
}> {
  const scripts = await page.locator('script[type="application/ld+json"]').allTextContents();
  for (const script of scripts) {
    try {
      const product = structuredProducts(JSON.parse(script))[0];
      if (product) {
        const rawVariants = product.hasVariant ?? product['gs1:hasVariant'];
        const variants = Array.isArray(rawVariants) ? rawVariants : rawVariants ? [rawVariants] : [];
        const matchingVariant = identifier
          ? variants.find((variant) => {
              if (!variant || typeof variant !== 'object') return false;
              const candidate = variant as StructuredProduct;
              return [candidate.sku, candidate.mpn, candidate['gs1:gtin']].some((value) =>
                typeof value === 'string' && value.toLowerCase() === identifier.toLowerCase(),
              );
            }) as StructuredProduct | undefined
          : undefined;
        return {
          productName: textValue(matchingVariant?.name ?? matchingVariant?.['gs1:productName'])
            ?? textValue(product.name ?? product['gs1:productName']),
          brandName: textValue(product.brand ?? product['gs1:brand'] ?? product['gs1:brandName']),
        };
      }
    } catch {
      // Ignore malformed JSON-LD and inspect other structured-data blocks.
    }
  }
  return { productName: null, brandName: null };
}

export function cleanBrandName(value: string | null): string | null {
  if (!value) return null;
  const cleaned = value
    .replace(/^\s*(marca\s*:\s*)/i, '')
    .replace(/^\s*(visita la tienda de|visita la tienda)\s*/i, '')
    .replace(/^\s*(by|de)\s+/i, '')
    .trim()
    .replace(/[\s.,;:·-]+$/, '');
  return cleaned || null;
}
