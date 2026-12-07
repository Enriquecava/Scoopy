import type { Locator, Page } from '@playwright/test';

const COMPOSITION_BUTTON_SELECTOR = '#extra-info-composition-button';
const COMPOSITION_EAN_SELECTOR =
  '#modal > div > div > div > div > div > div.block__container > div.block__container.block__container--fit > div:nth-child(3)';

export class ProductPage {
  readonly compositionButton: Locator;
  readonly compositionEan: Locator;

  constructor(page: Page) {
    this.compositionButton = page.locator(COMPOSITION_BUTTON_SELECTOR);
    this.compositionEan = page.locator(COMPOSITION_EAN_SELECTOR);
  }

  async getEan(): Promise<string | null> {
    await this.compositionButton.click();
    const compositionText = await this.compositionEan.innerText();
    return compositionText.match(/\bEAN\s*:\s*(\d+)\b/i)?.[1] ?? null;
  }
}
