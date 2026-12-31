import { getProductsBySSN, upsertProductPrice } from './postgres';
import { closeScraperIncident, openScraperIncident } from './incidents';
import { amazonScraper } from '../providers/amazon';
import { primorScraper } from '../providers/primor';
import { druniScraper } from '../providers/druni';
import { ScraperFn } from '../utils/types';
import { Browser, chromium } from '@playwright/test';
import { UUID } from 'crypto';
import {AMAZON_PROVIDER_ID,CARREFOUR_PROVIDER_ID, PRIMOR_PROVIDER_ID, DRUNI_PROVIDER_ID, EL_CORTE_INGLES_PROVIDER_ID} from '../utils/providers';
import { carrefourScraper } from '../providers/carrefour';
import { elCorteInglesScraper } from '../providers/elCorteIngles';
import { closeLogger, DEBUG_LOG_EVENT, LOG_EVENT, logger, normalizeLogError } from '../utils/logger';
import { captureFailureScreenshots, cleanupExpiredErrorScreenshots } from '../utils/errorScreenshots';

const headless = process.env.PLAYWRIGHTHEADLESS === 'True' ? true : false;
const MAX_SCRAPER_RETRIES = 3;
const RETRY_BASE_DELAY_MS = Number(process.env.SCRAPER_RETRY_BASE_DELAY_MS ?? 1000);

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isThrottleOrConnectionFailure(error: unknown): boolean {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /\b(429|503|captcha|rate.?limit|throttl|net::|timeout|connection reset|econn|socket hang up)\b/i.test(message);
}

const scrapers: Record<number, ScraperFn> = {
  [AMAZON_PROVIDER_ID]: amazonScraper,
  [CARREFOUR_PROVIDER_ID]: carrefourScraper,
  [PRIMOR_PROVIDER_ID]: primorScraper,
  [DRUNI_PROVIDER_ID]: druniScraper,
  [EL_CORTE_INGLES_PROVIDER_ID]: elCorteInglesScraper,
};

export async function scrapeAndStoreProductPrice(
  browser:Browser,
  asin: string,
  provider_id: number,
  product_id: UUID,
  providers_product_id: string,
  listing_updated_at: string,
  url: string,
): Promise<number> {
  if (!asin || asin.trim() === '') {
    logger.warn({ event: LOG_EVENT.INVALID_PRODUCT_INPUT, asin, provider_id }, 'ASIN is required');
    throw new Error('ASIN is required');
  }
  const scraper = scrapers[provider_id];
  if (!scraper) {
    logger.error({ event: LOG_EVENT.UNSUPPORTED_PROVIDER, provider_id, asin }, 'Unsupported provider requested');
    throw new Error(`Unsupported provider_id: ${provider_id}`);
  }

  await cleanupExpiredErrorScreenshots();
  
  const contextConfig = {
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
    extraHTTPHeaders: {
      'Accept-Language': 'es-ES,es;q=0.9',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
    }
  };

  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_SCRAPER_RETRIES; attempt += 1) {
    const context = await browser.newContext(contextConfig);

    try {
      await context.addInitScript(()=>{
        Object.defineProperty(navigator, 'webdriver', {
          get: () => false,
        })
      })
      const price = await scraper({ context: context, productId: asin, url: url });
      await context.close();
      await closeScraperIncident({ provider_id, product_id, providers_product_id, asin, ssn: asin, listing_updated_at });
      return price;
    } catch (error) {
      try {
        await captureFailureScreenshots(context, {
          source: 'scraper',
          providerId: provider_id,
          productId: asin,
          attempt,
          failureError: error,
        });
      } catch (screenshotError) {
        logger.error({
          event: DEBUG_LOG_EVENT.SCREENSHOT_FAILED,
          source: 'scraper',
          provider_id,
          product_id: asin,
          attempt,
          failure_error: normalizeLogError(error),
          error: normalizeLogError(screenshotError),
        }, 'Could not save scraper failure screenshot');
      }
      await context.close();
      lastError = error;
      logger.warn({
        event: LOG_EVENT.PROVIDER_SCRAPE_FAILED,
        asin,
        provider_id,
        product_id,
        attempt,
        maxAttempts: MAX_SCRAPER_RETRIES,
        error: normalizeLogError(error),
      }, `Provider scraper failed on attempt ${attempt}/${MAX_SCRAPER_RETRIES}`);

      if (attempt === MAX_SCRAPER_RETRIES) {
        await openScraperIncident({ provider_id, product_id, providers_product_id, asin, ssn: asin, listing_updated_at });
        throw error;
      }

      if (isThrottleOrConnectionFailure(error)) {
        const baseDelay = Number.isFinite(RETRY_BASE_DELAY_MS) && RETRY_BASE_DELAY_MS > 0
          ? RETRY_BASE_DELAY_MS
          : 1000;
        const backoffMs = baseDelay * (2 ** (attempt - 1));
        const jitterMs = Math.floor(Math.random() * Math.max(1, Math.round(backoffMs * 0.25)));
        logger.info({
          event: 'scraper.provider.retry_backoff',
          provider_id,
          attempt,
          retry_in_ms: backoffMs + jitterMs,
        }, 'Waiting before retrying a throttled or failed connection');
        await delay(backoffMs + jitterMs);
      }
    }
  }

  throw lastError ?? new Error(`Provider scraper failed for ${asin}`);
}

async function runFromCli(asin?: string): Promise<void> {

  const targetAsin = asin ?? process.argv[2];

  if (!targetAsin || targetAsin.trim() === '') {
    logger.warn({ event: LOG_EVENT.INVALID_CLI_INPUT }, 'ASIN is required');
    throw new Error('ASIN is required');
  }
  const providerArg = process.argv[3];
  const providerId = providerArg === undefined ? undefined : Number(providerArg);
  if (providerId !== undefined && (!Number.isInteger(providerId) || providerId <= 0)) {
    throw new Error('Provider ID must be a positive integer');
  }
  const products = await getProductsBySSN(targetAsin, providerId);
  if (!products) {
    logger.warn({ event: LOG_EVENT.PRODUCT_NOT_FOUND, asin: targetAsin }, 'No product found for SSN/ASIN');
    throw new Error(`No product found for SSN/ASIN: ${targetAsin}`);
  }
  const browser = await chromium.launch({ headless: headless,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--disable-extensions',
    ],
  });

  try{
    const price = await scrapeAndStoreProductPrice(
      browser,
      products.ssn,
      products.provider_id,
      products.product_id,
      products.providers_product_id,
      products.listing_updated_at,
      products.url,
    );
    
    await upsertProductPrice({
      providers_product_id: products.providers_product_id,
      ssn: products.ssn,
      listing_updated_at: products.listing_updated_at,
      price,
      currency: 'EUR',
    });
    logger.info({
      event: LOG_EVENT.PRODUCT_PRICE_SAVED,
      asin: products.ssn,
      provider_id: Number(products.provider_id),
      product_id: products.product_id,
      price,
      currency: 'EUR',
    }, 'Product price saved');
  } finally{
    await browser.close()
  }
}

if (require.main === module) {
  runFromCli().catch((error) => {
    logger.error({ event: LOG_EVENT.CLI_RUN_FAILED, error: normalizeLogError(error) }, 'CLI execution failed');
    closeLogger();
    process.exitCode = 1;
  }).finally(() => {
    closeLogger();
  });
}
