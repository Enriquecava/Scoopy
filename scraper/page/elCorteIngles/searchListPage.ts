import { Page, Locator } from '@playwright/test';

export class SearchListPage {
  private page: Page;
  readonly item: (productId: string) => Locator;
  readonly product: (productId: string) => Locator;

  constructor(page: Page) {
    this.page = page;
    this.product = (productId: string) => page
      .locator('[data-synth="LOCATOR_PRODUCT_PREVIEW_LIST"]')
      .filter({ has: page.locator(`a.product_preview-title[href*="${productId}"]`) })
      .first();
    this.item = (productId: string) => this.product(productId).locator('[aria-label="Precio de venta"]').first();
  }

  async clickItem(productId: string) {
    await this.openProduct(productId);
  }

  async openProduct(productId: string): Promise<void> {
    const product = this.product(productId);
    await product.waitFor({ state: 'visible' });
    const link = product.locator('a.product_preview-title[href*="' + productId + '"]').first();
    const href = await link.getAttribute('href');
    if (!href) throw new Error(`El Corte Inglés product link not found for identifier: ${productId}`);
    await this.page.goto(new URL(href, this.page.url()).toString());
  }

  async getItemImage(productId: string): Promise<Buffer> {
    const image = await this.product(productId).screenshot();
    if (!image) {
      throw new Error(`El Corte Inglés result image not found for identifier: ${productId}`);
    }
    return image;
  }

  async priceItem(productId: string): Promise<string> {
    const price = await this.item(productId).textContent();
    if (price === null) {
      throw new Error(`El Corte Inglés price not found for identifier: ${productId}`);
    }

    return price;
  }
}
