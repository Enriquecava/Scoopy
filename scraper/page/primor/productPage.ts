import type { Page } from '@playwright/test';
import { cleanBrandName, readPageText, readStructuredProduct } from '../../utils/productMetadata';

export class ProductPage {
  readonly productName;
  readonly brandName;

  constructor(private readonly page: Page) {
    this.productName = page.locator('h1.page-title [data-ui-id="page-title-wrapper"], h1.page-title [itemprop="name"]').first();
    this.brandName = page.locator('h1.page-title a[href]').first();
  }

  async getProductName(): Promise<string | null> {
    const structured = await readStructuredProduct(this.page);
    return await readPageText(this.page, [this.productName])
      ?? structured.productName;
  }

  async getBrandName(): Promise<string | null> {
    const structured = await readStructuredProduct(this.page);
    return cleanBrandName(structured.brandName ?? await readPageText(this.page, [this.brandName]));
  }
}
