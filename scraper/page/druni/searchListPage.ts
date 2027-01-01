import { Page, Locator } from '@playwright/test';

export class SearchListPage {
  private page: Page;
  readonly priceSale :Locator;
  readonly priceRegular :Locator;
  readonly item: Locator;

  constructor(page: Page) {
    this.page = page;
    this.priceSale = page.locator('[class="dfd-card-price dfd-card-price--sale"]')
    this.priceRegular = page.locator('[class="dfd-card-price"]');
    this.item = page.locator('.dfd-card-live:has(.dfd-card-type-product)')
  }

  async getItemImage(): Promise<Buffer> {
    const image = await this.item.screenshot();
    if (!image) {
      throw new Error(`Image not found`);
    }
    return image;
  }

  async openProduct(): Promise<void> {
    const card = this.item.first();
    await card.waitFor({ state: 'visible' });
    const link = card.locator('.dfd-card-link[href]').first();
    const href = await link.getAttribute('href');
    if (!href) throw new Error('Druni product link not found');
    await this.page.goto(new URL(href, this.page.url()).toString());
  }
  async priceItem(): Promise<string> {
    let price: string | null;
    if (await this.priceSale.count() > 0) {
      price = await this.priceSale.first().textContent();
    }
    else{
      price = await this.priceRegular.first().textContent();
    }
    if (price === null) {
      throw new Error(`Price not found`);
    }

    return price;
  }
}
