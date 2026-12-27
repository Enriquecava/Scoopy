import type { Page } from '@playwright/test';
import { cleanBrandName, readPageText, readStructuredProduct } from '../../utils/productMetadata';

export class ProductPage {
  readonly productName;
  readonly brandName;

  constructor(private readonly page: Page, private readonly productId?: string) {
    this.productName = page.locator('h1 .flex.gap-2, h1.page-title, h1.product-name, h1').first();
    this.brandName = page.locator('h1 a[href*="marcas/"]').first();
  }

  async getProductName(): Promise<string | null> {
    const structured = await readStructuredProduct(this.page, this.productId);
    return structured.productName ?? await readPageText(this.page, [this.productName]);
  }

  async getBrandName(): Promise<string | null> {
    const structured = await readStructuredProduct(this.page, this.productId);
    return cleanBrandName(await readPageText(this.page, [this.brandName]) ?? structured.brandName);
  }
}
