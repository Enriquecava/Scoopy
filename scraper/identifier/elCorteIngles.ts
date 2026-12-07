import { CookiesPage } from '../page/elCorteIngles/cookiePage';
import { ProductPage } from '../page/elCorteIngles/productPage';
import {
  IDENTIFIER_LOG_EVENT,
  logger,
  normalizeLogError,
} from '../utils/logger';
import type { IdentifierFn, ProductVariant } from '../utils/types';

export const elCorteInglesIdentifier: IdentifierFn = async ({ context, productUrl }) => {
  try {
    logger.info(
      { event: IDENTIFIER_LOG_EVENT.IDENTIFICATION_STARTED, provider: 'elCorteIngles' },
      'Starting El Corte Inglés product identifier extraction',
    );

    const page = await context.newPage();
    await page.goto(productUrl, { waitUntil: 'domcontentloaded' });
    await new CookiesPage(page).clickRejectButton();

    const ean = await new ProductPage(page).getEan();
    if (!ean) {
      logger.warn(
        { event: IDENTIFIER_LOG_EVENT.IDENTIFIER_NOT_FOUND, provider: 'elCorteIngles' },
        'No EAN found in El Corte Inglés product composition',
      );
      return [];
    }

    logger.info(
      {
        event: IDENTIFIER_LOG_EVENT.IDENTIFIER_EXTRACTED,
        provider: 'elCorteIngles',
        variant_count: 1,
      },
      'El Corte Inglés product identifier extracted',
    );

    const productVariant: ProductVariant = { variante: null, productId: ean };
    return [productVariant];
  } catch (error) {
    logger.error(
      {
        event: IDENTIFIER_LOG_EVENT.IDENTIFICATION_FAILED,
        provider: 'elCorteIngles',
        error: normalizeLogError(error),
      },
      'El Corte Inglés product identifier extraction failed',
    );
    throw error;
  }
};
