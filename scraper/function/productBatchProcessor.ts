import { scrapeAndStoreProductPrice } from './productProcessor';
import { getProducts, upsertProductPrice } from './postgres';
import { chromium } from '@playwright/test';
import { closeLogger, LOG_EVENT, logger, normalizeLogError } from '../utils/logger';
import { cleanupExpiredErrorScreenshots } from '../utils/errorScreenshots';

const headless = process.env.PLAYWRIGHTHEADLESS === 'True' ? true : false;
const DEFAULT_MAX_WORKERS = 4;
const DEFAULT_PROVIDER_MAX_WORKERS = 2;
const DEFAULT_PROVIDER_COOLDOWN_MS = 30_000;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function workersForBatch(productCount: number): number {
  const maxWorkers = positiveInteger(process.env.SCRAPER_MAX_WORKERS, DEFAULT_MAX_WORKERS);
  const minWorkers = Math.min(maxWorkers, positiveInteger(process.env.SCRAPER_MIN_WORKERS, 1));
  const sizeBasedWorkers = productCount >= 1000 ? 4 : productCount >= 100 ? 3 : productCount >= 10 ? 2 : 1;
  return Math.min(maxWorkers, Math.max(minWorkers, sizeBasedWorkers));
}

function isThrottleOrConnectionFailure(error: unknown): boolean {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /\b(429|503|captcha|rate.?limit|throttl|net::|timeout|connection reset|econn|socket hang up)\b/i.test(message);
}

export async function processProductsFromDatabase(): Promise<void> {
  const batchStartedAt = performance.now();
  let totalProducts = 0;
  let successfulProducts = 0;
  let failedProducts = 0;

  logger.info({ event: LOG_EVENT.BATCH_PROCESSING_STARTED }, 'Batch processing started');

  try {
    await cleanupExpiredErrorScreenshots();
    const result = await getProducts();
    totalProducts = result.length;
    const workerCount = workersForBatch(totalProducts);
    const providerMaxWorkers = positiveInteger(
      process.env.SCRAPER_PROVIDER_MAX_WORKERS,
      DEFAULT_PROVIDER_MAX_WORKERS,
    );
    const providerCooldownMs = positiveInteger(
      process.env.SCRAPER_PROVIDER_COOLDOWN_MS,
      DEFAULT_PROVIDER_COOLDOWN_MS,
    );
    logger.info({
      event: 'scraper.batch.concurrency_configured',
      total_products: totalProducts,
      worker_count: workerCount,
      max_workers: positiveInteger(process.env.SCRAPER_MAX_WORKERS, DEFAULT_MAX_WORKERS),
      provider_max_workers: providerMaxWorkers,
      provider_cooldown_ms: providerCooldownMs,
    }, 'Scraper batch concurrency configured');
    const browser = await chromium.launch({ headless: headless,
      args: [
        '--disable-blink-features=AutomationControlled',
        '--disable-extensions',
      ],
     });

    try {
      const providerQueues = new Map<number, typeof result>();
      for (const product of result) {
        const queue = providerQueues.get(product.provider_id) ?? [];
        queue.push(product);
        providerQueues.set(product.provider_id, queue);
      }
      const providerIds = [...providerQueues.keys()];
      const activeByProvider = new Map<number, number>();
      const providerCooldownUntil = new Map<number, number>();
      const throttledProviders = new Set<number>();
      let completedProducts = 0;
      let providerCursor = 0;

      const takeNextProduct = (): (typeof result)[number] | undefined => {
        const now = Date.now();
        for (let offset = 0; offset < providerIds.length; offset += 1) {
          const providerIndex = (providerCursor + offset) % providerIds.length;
          const providerId = providerIds[providerIndex];
          const queue = providerQueues.get(providerId)!;
          const cooldownUntil = providerCooldownUntil.get(providerId) ?? 0;
          const providerLimit = throttledProviders.has(providerId) ? 1 : providerMaxWorkers;
          if (queue.length === 0 || cooldownUntil > now || (activeByProvider.get(providerId) ?? 0) >= providerLimit) {
            continue;
          }

          providerCursor = (providerIndex + 1) % providerIds.length;
          activeByProvider.set(providerId, (activeByProvider.get(providerId) ?? 0) + 1);
          return queue.shift();
        }
        return undefined;
      };

      const processNextProduct = async (): Promise<void> => {
        while (completedProducts < totalProducts) {
          const product = takeNextProduct();
          if (!product) {
            await delay(100);
            continue;
          }

          const productStartedAt = performance.now();
          try {
            const price = await scrapeAndStoreProductPrice(
              browser,
              product.ssn,
              product.provider_id,
              product.product_id,
              product.providers_product_id,
              product.listing_updated_at,
              product.url,
            );
            await upsertProductPrice({
              providers_product_id: product.providers_product_id,
              ssn: product.ssn,
              listing_updated_at: product.listing_updated_at,
              price,
              currency: 'EUR',
            });
            successfulProducts += 1;
            logger.info({
              event: LOG_EVENT.PRODUCT_PRICE_SAVED,
              asin: product.ssn,
              provider_id: Number(product.provider_id),
              product_id: product.product_id,
              price,
              currency: 'EUR',
              elapsed_ms: Math.round(performance.now() - productStartedAt),
            }, 'Product price saved');
          } catch (error) {
            failedProducts += 1;
            logger.error({
              event: LOG_EVENT.PRODUCT_PROCESSING_FAILED,
              asin: product.ssn,
              provider_id: Number(product.provider_id),
              product_id: product.product_id,
              elapsed_ms: Math.round(performance.now() - productStartedAt),
              error: normalizeLogError(error),
            }, 'Error processing product');

            if (isThrottleOrConnectionFailure(error)) {
              throttledProviders.add(product.provider_id);
              providerCooldownUntil.set(product.provider_id, Date.now() + providerCooldownMs);
              logger.warn({
                event: 'scraper.provider.backoff_started',
                provider_id: product.provider_id,
                cooldown_ms: providerCooldownMs,
                provider_worker_limit: 1,
                error: normalizeLogError(error),
              }, 'Provider throttling detected; applying cooldown and reducing concurrency');
            }
          } finally {
            activeByProvider.set(product.provider_id, (activeByProvider.get(product.provider_id) ?? 1) - 1);
            completedProducts += 1;
          }
        }
      };

      await Promise.all(Array.from({ length: Math.min(workerCount, totalProducts) }, () => processNextProduct()));
    } finally {
      await browser.close();
    }
  } finally {
    logger.info({
      event: LOG_EVENT.BATCH_PROCESSING_COMPLETED,
      total_products: totalProducts,
      successful_products: successfulProducts,
      failed_products: failedProducts,
      elapsed_ms: Math.round(performance.now() - batchStartedAt),
    }, 'Batch processing completed');
  }
}

if (require.main === module) {
  processProductsFromDatabase().catch((error) => {
    logger.error({ event: LOG_EVENT.BATCH_PROCESSING_FAILED, error: normalizeLogError(error) }, 'Batch processing failed');
    process.exitCode = 1;
  }).finally(() => {
    closeLogger();
  });
}
