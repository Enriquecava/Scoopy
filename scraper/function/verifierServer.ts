import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { verifyProductExist } from './verifier';
import { extractProductIdentifier, ProductIdentifierError } from './identify';
import { isAllowedProductUrl } from './identifierNetworkPolicy';
import {
  AMAZON_PROVIDER_ID,
  CARREFOUR_PROVIDER_ID,
  DRUNI_PROVIDER_ID,
  EL_CORTE_INGLES_PROVIDER_ID,
  PRIMOR_PROVIDER_ID,
} from '../utils/providers';
import {
  IDENTIFIER_LOG_EVENT,
  VERIFIER_LOG_EVENT,
  logger,
  normalizeLogError,
} from '../utils/logger';

const PORT = Number(process.env.VERIFIER_PORT ?? 4000);
const SUPPORTED_PROVIDER_IDS = new Set([
  AMAZON_PROVIDER_ID,
  CARREFOUR_PROVIDER_ID,
  PRIMOR_PROVIDER_ID,
  DRUNI_PROVIDER_ID,
  EL_CORTE_INGLES_PROVIDER_ID,
]);
const MAX_BODY_BYTES = 16 * 1024;

type VerifierServerDependencies = {
  verifyProductExist: typeof verifyProductExist;
  extractProductIdentifier: typeof extractProductIdentifier;
};

type VerifierServerOptions = {
  internalToken?: string;
  maxBodyBytes?: number;
};

class BodyTooLargeError extends Error {}

function readBody(req: http.IncomingMessage, maxBodyBytes: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const contentLength = Number(req.headers['content-length']);
    if (Number.isFinite(contentLength) && contentLength > maxBodyBytes) {
      req.pause();
      reject(new BodyTooLargeError());
      return;
    }

    const chunks: Buffer[] = [];
    let receivedBytes = 0;
    req.on('data', (chunk: Buffer | string) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      receivedBytes += buffer.length;
      if (receivedBytes > maxBodyBytes) {
        req.pause();
        reject(new BodyTooLargeError());
        return;
      }
      chunks.push(buffer);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(
  res: http.ServerResponse,
  status: number,
  payload: unknown,
  headers: http.OutgoingHttpHeaders = {},
) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(payload));
}

function rejectAndClose(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  status: number,
  payload: unknown,
): void {
  req.pause();
  sendJson(res, status, payload, { Connection: 'close' });
  res.once('finish', () => req.destroy());
}

export function createVerifierServer(
  dependencies: VerifierServerDependencies = {
    verifyProductExist,
    extractProductIdentifier,
  },
  options: VerifierServerOptions = {},
) {
  const internalToken = options.internalToken ?? process.env.SCRAPER_INTERNAL_TOKEN;
  const maxBodyBytes = options.maxBodyBytes ?? MAX_BODY_BYTES;

  return http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      sendJson(res, 200, { status: 'ok' });
      return;
    }

    if (req.method === 'POST' && (req.url === '/identify' || req.url === '/verify')) {
      if (!internalToken) {
        rejectAndClose(req, res, 503, { error: 'internal_auth_not_configured' });
        return;
      }

      const authorization = req.headers.authorization ?? '';
      const providedToken = authorization.startsWith('Bearer ')
        ? Buffer.from(authorization.slice('Bearer '.length))
        : Buffer.alloc(0);
      const expectedToken = Buffer.from(internalToken);
      const authorized = providedToken.length === expectedToken.length &&
        timingSafeEqual(providedToken, expectedToken);
      if (!authorized) {
        rejectAndClose(req, res, 401, { error: 'unauthorized' });
        return;
      }
    }

    if (req.method === 'POST' && req.url === '/identify') {
      readBody(req, maxBodyBytes)
        .then(async (raw) => {
          let body: unknown;
          try {
            body = JSON.parse(raw || '{}');
          } catch {
            sendJson(res, 400, { error: 'invalid_request' });
            return;
          }

          if (
            typeof body !== 'object' ||
            body === null ||
            !('provider_id' in body) ||
            typeof body.provider_id !== 'number' ||
            !Number.isSafeInteger(body.provider_id) ||
            !SUPPORTED_PROVIDER_IDS.has(body.provider_id) ||
            !('product_url' in body) ||
            typeof body.product_url !== 'string' ||
            !isAllowedProductUrl(body.provider_id, body.product_url)
          ) {
            sendJson(res, 400, { error: 'invalid_request' });
            return;
          }

          try {
            const identifiers = await dependencies.extractProductIdentifier(
              body.provider_id,
              body.product_url,
            );
            sendJson(res, 200, { identifiers });
          } catch (error) {
            const code = error instanceof ProductIdentifierError
              ? error.code
              : 'identifier_failed';
            const status = code === 'identifier_not_found'
              ? 404
              : code === 'identifier_timeout'
                ? 504
                : 422;

            logger.error(
              {
                event: IDENTIFIER_LOG_EVENT.IDENTIFICATION_FAILED,
                provider_id: body.provider_id,
                error: normalizeLogError(error),
              },
              'Identifier request failed',
            );
            sendJson(res, status, { error: code });
          }
        })
        .catch((error) => {
          if (error instanceof BodyTooLargeError) {
            rejectAndClose(req, res, 413, { error: 'payload_too_large' });
            return;
          }
          logger.error(
            {
              event: IDENTIFIER_LOG_EVENT.IDENTIFICATION_FAILED,
              error: normalizeLogError(error),
            },
            'Could not read identifier request',
          );
          sendJson(res, 400, { error: 'invalid_request' });
        });
      return;
    }

    if (req.method !== 'POST' || req.url !== '/verify') {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }

    readBody(req, maxBodyBytes)
      .then(async (raw) => {
        const body = JSON.parse(raw || '{}');
        const providerId = Number(body.provider_id);
        const ssn = String(body.ssn ?? '');

        const result = await dependencies.verifyProductExist(providerId, ssn);
        sendJson(res, 200, {
          file_name: result.fileName,
          product_name: result.productName,
          brand_name: result.brandName,
        });
      })
      .catch((error) => {
        if (error instanceof BodyTooLargeError) {
          rejectAndClose(req, res, 413, { error: 'payload_too_large' });
          return;
        }
        logger.error(
          { event: VERIFIER_LOG_EVENT.REQUEST_FAILED, error: normalizeLogError(error) },
          'Verifier request failed',
        );
        sendJson(res, 422, {
          error: error instanceof Error ? error.message : 'Verification failed',
        });
      });
  });
}

if (require.main === module) {
  if (!process.env.SCRAPER_INTERNAL_TOKEN) {
    throw new Error('SCRAPER_INTERNAL_TOKEN must be configured before starting the verifier');
  }

  const server = createVerifierServer();
  server.listen(PORT, '0.0.0.0', () => {
    logger.info({ event: VERIFIER_LOG_EVENT.SERVER_STARTED, port: PORT }, 'Verifier server started');
  });

  process.on('SIGTERM', () => {
    server.close();
  });
}
