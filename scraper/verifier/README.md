# Verifier

This folder contains the provider-specific verifier flows used to confirm that a product can be found in the tenant website and to capture a screenshot of the matched result.

## Purpose

The verifier is useful when you want visual confirmation that a product identifier is still valid in a provider storefront.

Input:
- `provider_id` (numeric tenant id)
- `ssn` (provider product identifier used by that tenant)

Output:
- Screenshot filename and the product name and brand read from the provider product page. Name and brand can be `null` when the provider does not expose them.
- On failure, a diagnostic PNG is saved to `scraper/tmp/error-screenshots` before the browser closes.

## Entry Point

Main function: `verifyProductExist(provider_id: number, ssn: string): Promise<{ fileName: string; productName: string | null; brandName: string | null }>`

Defined in:
- `scraper/function/verifier.ts`

Provider implementations in this folder:
- `amazon.ts`
- `carrefour.ts`
- `druni.ts`
- `elCorteIngles.ts`
- `primor.ts`

## Provider Mapping

The verifier resolves the provider implementation using these ids:

| Provider | provider_id |
| --- | --- |
| Amazon | 1 |
| Carrefour | 2 |
| Primor | 3 |
| Druni | 4 |
| El Corte Ingles | 5 |

## How It Works

1. Validates that `ssn` is present.
2. Selects the provider verifier from the provider map.
3. Launches a Playwright Chromium browser.
4. Creates a browser context with anti-bot oriented defaults (user-agent, headers, webdriver override).
5. Fetches the provider base URL from PostgreSQL (`providers.url`).
6. Runs the provider-specific search flow.
7. Captures the matched search result as a PNG buffer, then opens its product page and reads the product name and brand.
8. Persists the screenshot under `scraper/tmp/screenshot` and returns the filename and metadata.
9. Always closes the browser in `finally`.

When verification fails after a page has opened, the current page is captured
before Chromium is closed. This also applies to verification timeouts. The
diagnostic capture is separate from the successful result screenshot and is
not returned to the API.

## Environment and Data Requirements

Required database environment variables:
- `PGHOST`
- `PGPORT`
- `PGUSER`
- `PGPASSWORD`
- `PGDATABASE`

Required DB data:
- The provider must exist in `providers` with a valid `url`.
- The `provider_id` passed to the function must be one of the supported ids.

## Logging

Verifier structured log events are exposed through `VERIFIER_LOG_EVENT` in `scraper/utils/logger.ts`.

Main events:
- `verifier.verification.started`
- `verifier.verification.image_obtained`
- `verifier.verification.failed`
- `verifier.provider.failed_to_get_url`
- `verifier.input.invalid_product`
- `verifier.provider.unsupported`

Verifier logs are written as structured JSON to stdout. In Docker, inspect them
with `docker compose logs verifier` or forward the container logs through the
deployment's logging collector.

## Run It Manually

Use the debug entry point from the `scraper/` directory to run the verifier manually. It persists the screenshot and prints the filename and metadata:

```bash
npx tsx function/debug-verifier.ts 4 2611823
```

This creates a screenshot file under `scraper/tmp/screenshot/` and prints its filename and metadata.
Failure screenshots are written to `scraper/tmp/error-screenshots/`. In Docker
Compose this same host folder is mounted into both scraper and verifier services.
Set `ERROR_SCREENSHOT_DIR` to use a different local or container path.
Diagnostic screenshots older than seven days are removed during verifier
requests and scraper runs.
The `debug.screenshot.saved` log records the screenshot's `file_names` and the
failure's `failure_error.name` and `failure_error.message`.

## Common Failures

- `SSN is required`: empty or blank `ssn`.
- `Unsupported provider_id`: provider id is not in the mapping.
- Provider URL fetch failure: missing/invalid provider row in `providers`.
- Selector errors/timeouts: tenant page structure changed and the provider verifier/page objects need updates.
