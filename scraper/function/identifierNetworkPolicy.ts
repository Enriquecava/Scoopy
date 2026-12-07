import { isIP } from 'node:net';
import {
  AMAZON_PROVIDER_ID,
  CARREFOUR_PROVIDER_ID,
  DRUNI_PROVIDER_ID,
  EL_CORTE_INGLES_PROVIDER_ID,
  PRIMOR_PROVIDER_ID,
} from '../utils/providers';

const PROVIDER_DOMAINS = new Map<number, string>([
  [AMAZON_PROVIDER_ID, 'amazon.es'],
  [CARREFOUR_PROVIDER_ID, 'carrefour.es'],
  [PRIMOR_PROVIDER_ID, 'primor.eu'],
  [DRUNI_PROVIDER_ID, 'druni.es'],
  [EL_CORTE_INGLES_PROVIDER_ID, 'elcorteingles.es'],
]);

const MAX_PRODUCT_URL_LENGTH = 2048;

function normalizedHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
}

function matchesProviderDomain(hostname: string, providerId: number): boolean {
  const providerDomain = PROVIDER_DOMAINS.get(providerId);
  if (!providerDomain) return false;

  const normalized = normalizedHostname(hostname).replace(/^www\./, '');
  return normalized === providerDomain || normalized.endsWith(`.${providerDomain}`);
}

function isUnsafeHostname(hostname: string): boolean {
  const normalized = normalizedHostname(hostname);
  return isIP(normalized) !== 0 ||
    !normalized.includes('.') ||
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal') ||
    normalized === 'host.docker.internal';
}

function isAllowedWebUrl(url: URL): boolean {
  const validPort = url.protocol === 'https:'
    ? url.port === '' || url.port === '443'
    : url.port === '' || url.port === '80';

  return (url.protocol === 'https:' || url.protocol === 'http:') &&
    validPort &&
    !url.username &&
    !url.password &&
    !isUnsafeHostname(url.hostname);
}

export function isAllowedProductUrl(providerId: number, productUrl: string): boolean {
  if (productUrl.length === 0 || productUrl.length > MAX_PRODUCT_URL_LENGTH) return false;

  try {
    const url = new URL(productUrl);
    return url.protocol === 'https:' &&
      (url.port === '' || url.port === '443') &&
      !url.username &&
      !url.password &&
      matchesProviderDomain(url.hostname, providerId);
  } catch {
    return false;
  }
}

export function isAllowedIdentifierRequestUrl(
  requestUrl: string,
  providerId: number,
  isMainFrameNavigation: boolean,
): boolean {
  try {
    const url = new URL(requestUrl);
    if (!isAllowedWebUrl(url)) return false;
    return !isMainFrameNavigation || matchesProviderDomain(url.hostname, providerId);
  } catch {
    return false;
  }
}
