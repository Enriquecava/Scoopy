import type { Page } from '@playwright/test';
import { cleanBrandName, readPageText, readStructuredProduct } from '../../utils/productMetadata';

export class ProductPage {
  readonly productName;
  readonly brandName;

  constructor(private readonly page: Page) {
    this.productName = page.locator('h1').first();
    this.brandName = page
      .locator('.nutrition-more-info__container')
      .filter({ has: page.locator('p.info-title').filter({ hasText: /^Marca$/ }) })
      .locator('p.info-txt')
      .first();
  }

  async getProductName(): Promise<string | null> {
    const structured = await readStructuredProduct(this.page);
    return await readPageText(this.page, [this.productName])
      ?? structured.productName;
  }

  async getBrandName(): Promise<string | null> {
    const structured = await readStructuredProduct(this.page);
    const detectedBrand = cleanBrandName(
      await readPageText(this.page, [this.brandName]) ?? structured.brandName,
    );
    if (detectedBrand && /^dodot(?:\s|$)/i.test(detectedBrand)) return 'Dodot';
    return detectedBrand;
  }
}
