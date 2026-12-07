import type { Locator, Page } from '@playwright/test';

const COMPOSITION_BUTTON_SELECTOR = '#extra-info-composition-button';
const COMPOSITION_MODAL_SELECTOR = '#modal';

export class ProductPage {
  readonly compositionButton: Locator;
  readonly compositionModal: Locator;

  constructor(page: Page) {
    this.compositionButton = page.locator(COMPOSITION_BUTTON_SELECTOR);
    this.compositionModal = page.locator(COMPOSITION_MODAL_SELECTOR);
  }

  async getEan(): Promise<string | null> {
    await this.compositionButton.click();
    const compositionText = await this.compositionModal.innerText();
    return compositionText.match(/\bEAN\s*:\s*(\d+)\b/i)?.[1] ?? null;
  }
}
