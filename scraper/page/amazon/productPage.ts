import { Locator, Page } from '@playwright/test';
import { cleanBrandName, readPageText, readStructuredProduct } from '../../utils/productMetadata';

export class ProductPage {
  private page: Page;
  private readonly productIdentify: Locator;
  readonly productName: Locator;
  readonly brandName: Locator;

  constructor(page: Page) {
    this.page = page;
    this.productIdentify = page.locator('#detailBullets_feature_div li span').filter({ hasText: /^ASIN/ })
    .locator('xpath=following-sibling::span')
    this.productName = page.locator('#productTitle');
    this.brandName = page.locator('#bylineInfo');
  }

  async getAsin(): Promise<string> {
    await this.productIdentify.first().waitFor();
    const asin = (await this.productIdentify.first().textContent())?.trim();
    if (!asin) {
      throw new Error('Amazon ASIN not found');
    }

    return asin;
  }

  async getProductName(): Promise<string | null> {
    return await readPageText(this.page, [this.productName])
      ?? (await readStructuredProduct(this.page)).productName;
  }

  async getBrandName(): Promise<string | null> {
    const visibleBrand = cleanBrandName(await readPageText(this.page, [this.brandName]));
    return visibleBrand ?? cleanBrandName((await readStructuredProduct(this.page)).brandName);
  }
}

