import { Page, Locator } from '@playwright/test';

export class SearchListPage {
  private page: Page;
  readonly item: Locator;
  readonly product:Locator

  constructor(page: Page) {
    this.page = page;
    this.item = page.locator('[data-test="result-current-price"]')
    this.product = page.locator('[data-test="result-current-price"]').first().locator('xpath=ancestor::article').first();
  }

  async clickItem() {
    await this.openProduct();
  }

  async openProduct(): Promise<void> {
    await this.product.waitFor({ state: 'visible' });
    const link = this.product.locator('a[href]').first();
    const href = await link.getAttribute('href');
    if (!href) throw new Error('Carrefour product link not found');
    await this.page.goto(new URL(href, this.page.url()).toString());
  }

  async getItemImage(): Promise<Buffer> {
    const image = await this.product.screenshot();
    if (!image) {
      throw new Error(`Image not found`);
    }
    return image;
  }

  async priceItem(): Promise<string> {
    const price = await this.item.textContent();
    if (price === null) {
      throw new Error(`Price not found`);
    }

    return price;
  }
}
