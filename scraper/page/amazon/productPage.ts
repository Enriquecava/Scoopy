import { Locator, Page } from '@playwright/test';

export class ProductPage {
  private page: Page;
  private readonly productIdentify: Locator;

  constructor(page: Page) {
    this.page = page;
    this.productIdentify = page.locator('#detailBullets_feature_div li span').filter({ hasText: /^ASIN/ })
    .locator('xpath=following-sibling::span')
  }

  async getAsin(): Promise<string> {
    await this.productIdentify.first().waitFor();
    const asin = (await this.productIdentify.first().textContent())?.trim();
    if (!asin) {
      throw new Error('Amazon ASIN not found');
    }

    return asin;
  }
}

