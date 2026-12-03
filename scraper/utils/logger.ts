import pino from 'pino';

export const LOG_EVENT = {
  PROVIDER_SCRAPE_STARTED: 'scraper.provider.started',
  PROVIDER_PRICE_OBTAINED: 'scraper.provider.price_obtained',
  PROVIDER_SCRAPE_FAILED: 'scraper.provider.failed',
  PRODUCT_PRICE_SAVED: 'scraper.product.price_saved',
  PRODUCT_PROCESSING_FAILED: 'scraper.product.processing_failed',
  BATCH_PROCESSING_STARTED: 'scraper.batch.started',
  BATCH_PROCESSING_COMPLETED: 'scraper.batch.completed',
  BATCH_PROCESSING_FAILED: 'scraper.batch.failed',
  INVALID_PRODUCT_INPUT: 'scraper.input.invalid_product',
  INVALID_CLI_INPUT: 'scraper.input.invalid_cli',
  PRODUCT_NOT_FOUND: 'scraper.product.not_found',
  UNSUPPORTED_PROVIDER: 'scraper.provider.unsupported',
  CLI_RUN_FAILED: 'scraper.cli.failed',
  SCRAPER_INCIDENT_OPENED: 'scraper.incident.opened',
  SCRAPER_INCIDENT_ALREADY_OPEN: 'scraper.incident.already_open',
  SCRAPER_INCIDENT_RESOLVED: 'scraper.incident.resolved',
  SCRAPER_INCIDENT_NO_OPEN: 'scraper.incident.no_open',
  FAILURE_SCREENSHOT_SAVED: 'scraper.failure_screenshot.saved',
  FAILURE_SCREENSHOT_FAILED: 'scraper.failure_screenshot.failed',
  BROWSER_CONTEXT_CLOSE_FAILED: 'scraper.browser.context_close_failed',
  INVALID_TIMEOUT_CONFIG: 'scraper.configuration.invalid_timeout',
} as const;

export const VERIFIER_LOG_EVENT = {
  VERIFICATION_STARTED: 'verifier.verification.started',
  VERIFICATION_IMAGE_OBTAINED: 'verifier.verification.image_obtained',
  VERIFICATION_FAILED: 'verifier.verification.failed',
  FAILED_TO_GET_PROVIDER_URL: 'verifier.provider.failed_to_get_url',
  INVALID_PRODUCT_INPUT: 'verifier.input.invalid_product',
  UNSUPPORTED_PROVIDER: 'verifier.provider.unsupported',
  SERVER_STARTED: 'verifier.server.started',
  REQUEST_FAILED: 'verifier.server.request_failed',
  FAILURE_SCREENSHOT_SAVED: 'verifier.failure_screenshot.saved',
  FAILURE_SCREENSHOT_FAILED: 'verifier.failure_screenshot.failed',
  BROWSER_CLOSE_FAILED: 'verifier.browser.close_failed',
  BROWSER_CLOSE_TIMED_OUT: 'verifier.browser.close_timed_out',
  INVALID_TIMEOUT_CONFIG: 'verifier.configuration.invalid_timeout',
} as const;

export function normalizeLogError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
    };
  }

  return {
    message: String(error),
  };
}

// In Docker, all logs must go to stdout so they can be collected by the container runtime
// and forwarded to Grafana/Loki or other logging systems. File-based logging is not
// recommended in containerized environments.
export const logger = pino(
  {
    base: {
      service: 'scoopy-scraper',
    },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: [
      'password',
      'token',
      'cookie',
      'authorization',
      'req.headers.authorization',
      'destinationheaders.cookie',
      'headers.authorization',
      'headers.cookie',
    ],
  },
  pino.destination({
    dest: 1, // stdout
    sync: false,
  }),
);

export function flushLogger(): void {
  if (typeof (logger as { flush?: () => void }).flush === 'function') {
    (logger as { flush: (callback?: (error?: Error) => void) => void }).flush((error) => {
      if (error) {
        console.error('Failed to flush scraper logger:', error);
      }
    });
  }
}

export function closeLogger(): void {
  if (typeof (logger as { flush?: () => void }).flush === 'function') {
    (logger as { flush: (callback?: (error?: Error) => void) => void }).flush((error) => {
      if (error) {
        console.error('Failed to flush scraper logger:', error);
      }
    });
  }
}
