import { logger, normalizeLogError, VERIFIER_LOG_EVENT } from '../utils/logger';
import { VerifierFn } from '../utils/types';
import { CookiesPage } from '../page/elCorteIngles/cookiePage';
import { HomePage } from '../page/elCorteIngles/homePage';
import { SearchListPage } from '../page/elCorteIngles/searchListPage';
import { ProductPage } from '../page/elCorteIngles/productPage';

export const elCorteInglesVerifier: VerifierFn = async ({ context, productId, url }) => {
  try {
    logger.info(
      { event: VERIFIER_LOG_EVENT.VERIFICATION_STARTED, provider: 'elCorteIngles', productId },
      'Starting El Corte Ingles verification',
    );
const page = await context.newPage();
    await page.goto(url);
    const cookiesPage = new CookiesPage(page);
    const homePage = new HomePage(page);
    const searchListPage = new SearchListPage(page);
    
    await cookiesPage.clickRejectButton();
    await homePage.searchForReference(productId);

    await searchListPage.openProduct(productId);
    const productPage = new ProductPage(page);
    await cookiesPage.clickRejectButton();
    const screenshot = await productPage.getProductImage();
    const productName = await productPage.getProductName();
    const brandName = await productPage.getBrandName();
    logger.info(
      { event: VERIFIER_LOG_EVENT.VERIFICATION_IMAGE_OBTAINED, provider: 'elCorteIngles', productId },
      'El Corte Ingles product image obtained',
    );
    //const base64 = image.toString('base64');
    //const dataUri = `data:image/png;base64,${base64}`;
    return { screenshot, productName, brandName };
  } catch (error) {
    logger.error(
      {
        event: VERIFIER_LOG_EVENT.VERIFICATION_FAILED,
        provider: 'elCorteIngles',
        productId,
        error: normalizeLogError(error),
      },
      'El Corte Ingles verification failed',
    );
    throw error;
  }
};
