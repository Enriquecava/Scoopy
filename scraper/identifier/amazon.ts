import { CookiesPage } from '../page/amazon/cookiesPage';
import { ProductPage } from '../page/amazon/productPage';
import { IDENTIFIER_LOG_EVENT, logger, normalizeLogError } from '../utils/logger';
import type { IdentifierFn } from '../utils/types';

export const amazonIdentifier: IdentifierFn = async ({ context, productUrl }) => {
  try {
    logger.info(
      { event: IDENTIFIER_LOG_EVENT.IDENTIFICATION_STARTED, provider: 'amazon' },
      'Starting Amazon product identifier extraction',
    );

    const page = await context.newPage();
    await page.goto(productUrl);

    const cookiesPage = new CookiesPage(page);
    const productPage = new ProductPage(page);

    await cookiesPage.clickAcceptButton();
    const asin = await productPage.getAsin();
    const variants = [{ variante: null, productId: asin.trim() }];
    logger.info(
      {
        event: IDENTIFIER_LOG_EVENT.IDENTIFIER_EXTRACTED,
        provider: 'amazon',
        variant_count: variants.length,
      },
      'Amazon product identifiers extracted',
    );
    return variants;
  } catch (error) {
    logger.error(
      {
        event: IDENTIFIER_LOG_EVENT.IDENTIFICATION_FAILED,
        provider: 'amazon',
        error: normalizeLogError(error),
      },
      'Amazon product identifier extraction failed',
    );
    throw error;
  }
};
