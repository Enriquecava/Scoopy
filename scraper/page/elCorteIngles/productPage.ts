import type { Locator, Page } from '@playwright/test';
import { cleanBrandName, readPageText, readStructuredProduct } from '../../utils/productMetadata';

const COMPOSITION_BUTTON_SELECTOR = '#extra-info-composition-button';
const COMPOSITION_MODAL_SELECTOR = '#modal';

export class ProductPage {
  private readonly page: Page;
  readonly productName: Locator;
  readonly brandName: Locator;
  readonly productImage: Locator;
  readonly compositionButton: Locator;
  readonly compositionModal: Locator;

  constructor(page: Page) {
    this.page = page;
    this.productName = page.locator('[data-synth="LOCATOR_PRODUCT_TITLE"], h1').first();
    this.brandName = page.locator('[data-synth="LOCATOR_PRODUCT_BRAND"], [data-testid="product-brand"], [itemprop="brand"]').first();
    this.productImage = page.locator('img.carousel-elements__item_img').first();
    this.compositionButton = page.locator(COMPOSITION_BUTTON_SELECTOR);
    this.compositionModal = page.locator(COMPOSITION_MODAL_SELECTOR);
  }

  async getEan(): Promise<string | null> {
    await this.compositionButton.click();
    const compositionText = await this.compositionModal.innerText();
    return compositionText.match(/\bEAN\s*:\s*(\d+)\b/i)?.[1] ?? null;
  }

  async getProductName(): Promise<string | null> {
    const structured = await readStructuredProduct(this.page);
    return await readPageText(this.page, [this.productName])
      ?? structured.productName;
  }

  async getBrandName(): Promise<string | null> {
    const structured = await readStructuredProduct(this.page);
    return cleanBrandName(await readPageText(this.page, [this.brandName]) ?? structured.brandName);
  }

  async getProductImage(): Promise<Buffer> {
    await this.productImage.waitFor({ state: 'visible' });
    await this.productImage.evaluate(async (image: HTMLImageElement) => {
      if (!image.complete || image.naturalWidth === 0) {
        await image.decode();
      }
    });
    return this.productImage.screenshot();
  }
}
