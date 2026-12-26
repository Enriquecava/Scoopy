import { Page,Locator } from '@playwright/test';

export class CookiesPage {
  private page: Page;
  readonly rejectButton: Locator;
  readonly acceptRegionButton: Locator;


  constructor(page: Page) {
    this.page = page;
    this.rejectButton = page.locator('#onetrust-reject-all-handler');
    this.acceptRegionButton = page.locator('.region-modal button[aria-label^="Aceptar"]');
  }
  
  async clickRejectButton(): Promise<void> {
    await this.rejectButton.waitFor({ state: 'visible', timeout: 6000 }).catch(() => {});
    if (await this.rejectButton.isVisible().catch(() => false)) {
      await this.rejectButton.click();
    }

    await this.acceptRegionButton.waitFor({ state: 'visible', timeout: 2000 }).catch(() => {});
    if (await this.acceptRegionButton.isVisible().catch(() => false)) {
      await this.acceptRegionButton.click();
    }
  }

}
