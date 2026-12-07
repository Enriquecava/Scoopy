import { BrowserContext } from '@playwright/test';

export type ScraperInput = {
  context: BrowserContext,
  productId: string; // asin, sku, ean...
  url:string;
};

export type ScraperFn = (input: ScraperInput) => Promise<number>;
export type VerifierFn = (input: ScraperInput) => Promise<Buffer>;

export type IdentifierInput = {
  context: BrowserContext,
  productUrl: string;
};

export type ProductVariant = {
  variante: string | null;
  productId: string;
};

export type IdentifiedProductVariant = {
  variante: string | null;
  sku: string;
};

export type IdentifierFn = (input: IdentifierInput) => Promise<ProductVariant[]>;