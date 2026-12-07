import http from 'node:http';
import { verifyProductExist } from './verifier';
import { extractProductIdentifier, ProductIdentifierError } from './identify';
import {
  IDENTIFIER_LOG_EVENT,
  VERIFIER_LOG_EVENT,
  logger,
  normalizeLogError,
} from '../utils/logger';

const PORT = Number(process.env.VERIFIER_PORT ?? 4000);
const SUPPORTED_PROVIDER_IDS = new Set([1, 2, 3, 4, 5]);

type VerifierServerDependencies = {
  verifyProductExist: typeof verifyProductExist;
  extractProductIdentifier: typeof extractProductIdentifier;
};

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

export function createVerifierServer(
  dependencies: VerifierServerDependencies = {
    verifyProductExist,
    extractProductIdentifier,
  },
) {
  return http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      sendJson(res, 200, { status: 'ok' });
      return;
    }

    if (req.method === 'POST' && req.url === '/identify') {
      readBody(req)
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
            body.product_url.trim() === ''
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

    readBody(req)
      .then(async (raw) => {
        const body = JSON.parse(raw || '{}');
        const providerId = Number(body.provider_id);
        const ssn = String(body.ssn ?? '');

        const fileName = await dependencies.verifyProductExist(providerId, ssn);
        sendJson(res, 200, { file_name: fileName });
      })
      .catch((error) => {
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
  const server = createVerifierServer();
  server.listen(PORT, '0.0.0.0', () => {
    logger.info({ event: VERIFIER_LOG_EVENT.SERVER_STARTED, port: PORT }, 'Verifier server started');
  });

  process.on('SIGTERM', () => {
    server.close();
  });
}
