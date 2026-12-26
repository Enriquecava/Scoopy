import { Page, Locator } from '@playwright/test';

export class SearchListPage {
  private page: Page;
  readonly item: (asin: string) => Locator;

  constructor(page: Page) {
    this.page = page;
    this.item = (asin: string) => page.locator(`[data-asin="${asin}"][role="listitem"]`);
  }

  async clickItem(asin: string) {
    await this.openProduct(asin);
  }

  async openProduct(asin: string): Promise<void> {
    const card = this.item(asin).first();
    await card.waitFor({ state: 'visible' });
    const link = card.locator('h2 a, a.a-link-normal').first();
    const href = await link.getAttribute('href');
    if (!href) throw new Error(`Amazon product link not found for ASIN: ${asin}`);
    await this.page.goto(new URL(href, this.page.url()).toString());
  }
  async getItemImage(asin: string): Promise<Buffer> {
    await this.item(asin).first().waitFor();
    return await this.item(asin).first().screenshot();
  }

  async priceItem(asin: string): Promise<string> {
    const itemLocator = this.item(asin).first();
    const price = await itemLocator.locator('span[data-a-size="xl"][data-a-color="base"].a-price').textContent();

    if (price === null) {
      throw new Error(`Price not found for ASIN: ${asin}`);
    }

    return price;
  }
}
