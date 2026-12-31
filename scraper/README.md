# Scraper

This package contains the browser automation layer used by Scoopy to collect product prices from different tenants and persist them in PostgreSQL.

The scraper is written in TypeScript and uses Playwright to drive real browser sessions. Each tenant has its own scraping flow because the search inputs, cookie dialogs, result selectors, and price widgets are different.

## What This Scraper Does

At a high level, the scraper:

1. Reads a product identifier from the database or from the CLI.
2. Chooses the correct tenant-specific scraper based on `provider_id`.
3. Opens a Playwright browser context with a realistic user agent and browser flags.
4. Navigates to the tenant site, handles cookies or modals, searches the product, and extracts the current price.
5. Stores the resulting price in the `price_histories` table.

The batch processor can iterate through all products in `providers_products`, while the single-product processor can scrape one product by its SSN and provider mapping.

## Verifier

The scraper also includes a verifier flow that checks whether a product exists in the provider website and returns a screenshot image buffer for visual validation.

Use this guide for verifier details, provider mapping, and manual execution examples:

- [Verifier guide](verifier/README.md)

## Product Identifier Lookup

The identifier flow is orchestrated by `function/identify.ts`. Each provider function receives a Playwright context and product URL, and returns a `Promise<ProductVariant[]>`. A provider result contains one item per product ID:

```ts
type ProductVariant = {
  variante: string | null;
  productId: string;
};
```

Use `variante: null` when a product has one SKU and no selectable variant.
Carrefour reads the `sku` from its schema.org `Product` JSON-LD and returns it with `variante: null`.
El Corte Inglés opens the product composition details and extracts its EAN, returned with `variante: null`.
The `identify` orchestrator exposes these as `{ identifiers: [{ variante, sku }] }` to the API.
The verifier endpoint requires `Authorization: Bearer <SCRAPER_INTERNAL_TOKEN>`.
Identifier browser traffic uses `IDENTIFIER_EGRESS_PROXY_URL`; the Docker
deployment routes it through the private Squid proxy, which blocks private and
reserved destination IPs. Do not expose port 4000 publicly.

## Architecture

```mermaid
flowchart LR
    A[providers_products / CLI SSN] --> B[productProcessor]
    B --> C{provider_id}
    C --> D[Amazon scraper]
    C --> E[Carrefour scraper]
    C --> F[Druni scraper]
    C --> G[Primor scraper]
    D --> H[Price extraction]
    E --> H
    F --> H
    G --> H
    H --> I[(PostgreSQL price_histories)]
```

## Important Concepts

- `SSN`: the internal product key stored in `providers_products.ssn`. The CLI uses this value to resolve the target tenant and product record.
- `provider_id`: the numeric tenant identifier used to pick the correct scraper implementation.
- `product_id`: the UUID of the product record stored in the database.
- `PLAYWRIGHTHEADLESS`: when set to `True`, the browser runs in headless mode. The code checks for the exact string `True`.
- `SCRAPER_LOG_FILE`: optional file path for persistent logs. If configured, logs are written to that file in addition to the default output.

## Tenant Guides

Each tenant has its own detailed guide with the search flow, selectors, and the common ways to identify the product key used by the scraper.

- [Amazon tenant guide](docs/tenants/amazon.md)
- [Carrefour tenant guide](docs/tenants/carrefour.md)
- [Druni tenant guide](docs/tenants/druni.md)
- [Primor tenant guide](docs/tenants/primor.md)

## Setup

1. Install the package dependencies from this directory.
2. Copy `example.env` to your local environment file and populate the PostgreSQL values.
3. Make sure the database contains the `providers_products` records you want to scrape.

Required environment variables:

- `PGHOST`
- `PGPORT`
- `PGUSER`
- `PGPASSWORD`
- `PGDATABASE`

Optional environment variables:

- `PLAYWRIGHTHEADLESS`
- `SCRAPER_LOG_FILE`
- `ERROR_SCREENSHOT_DIR` (defaults to `scraper/tmp/error-screenshots` when run from the repository root, or `tmp/error-screenshots` when run from `scraper/`)

## Manual Execution

Build the TypeScript sources first:

```bash
cd scraper
npm install
```

Run a single product scrape by SSN from `scraper/`:

```bash
npx tsx function/productProcessor.ts <SSN> [provider_id]
```

The provider ID is required if the same SSN exists at more than one provider.
The batch processor handles each provider listing independently, including
multiple presentations of the same product at one provider.

## Batch scraper concurrency

The batch chooses its global worker count from the number of listings returned
by the database query: 1–9 listings use 1 worker, 10–99 use 2, 100–999 use 3,
and 1,000 or more use 4. `SCRAPER_MAX_WORKERS` caps that value (default `4`),
and `SCRAPER_MIN_WORKERS` sets its floor (default `1`). Each provider starts
with at most 2 active products; `SCRAPER_PROVIDER_MAX_WORKERS` changes that
limit (default `2`). Workers share one Playwright browser and create a separate
context per product.

Rate limit, CAPTCHA, timeout, and connection failures use up to three scrape
attempts. Transient failures wait with exponential backoff and jitter; after
the final failed attempt, new work for that provider waits for
`SCRAPER_PROVIDER_COOLDOWN_MS` (default `30000`) and that provider's concurrency
limit is reduced to 1 for the rest of the batch. Other providers keep running.
`SCRAPER_RETRY_BASE_DELAY_MS` controls the first retry delay (default `1000` ms);
the next delay doubles, with up to 25% random jitter.

Identify and verify are not changed by these batch settings. Their concurrency
can be tuned separately when operational metrics are available.

Run the batch processor for all products in the database from `scraper/`:
```bash
npx tsx function/productBatchProcessor.ts
```

The database integration test requires an isolated, migrated PostgreSQL
database whose name ends in `_test`. Set the usual `PGHOST`, `PGPORT`, `PGUSER`,
`PGPASSWORD` and `PGDATABASE` variables, then run from `scraper/`:

```bash
node --import tsx --test test/postgres.test.ts
```

The product-detail browser tests reuse the scraper's Playwright dependency.
Start the frontend built with its default API URL (`http://localhost:3000`),
then run from `scraper/` with `FRONTEND_TEST_URL` set to that frontend's URL:

```bash
FRONTEND_TEST_URL=http://localhost:4173 node --import tsx --test test/product-detail.test.ts
```

These browser tests mock the API; they do not modify application data.

If you want browser windows visible while debugging, leave `PLAYWRIGHTHEADLESS` unset or set it to any value other than `True`.

When a scraper attempt, verifier request, or URL identification fails, open
browser pages are saved as PNG files before the browser closes. The screenshots
use the shared `scraper/tmp/error-screenshots` directory by default. Set
`ERROR_SCREENSHOT_DIR` to change the destination. Each scraper retry has its
own screenshot. Diagnostic images older than seven days are removed during
scraper runs, verifier requests, and identifier requests.
The structured `debug.screenshot.saved` log includes `file_names` and
`failure_error` (`name` and `message`), so the image can be correlated with
the error in Grafana and then located in the mounted folder.

## Automatic Execution

The recommended automation path is to compile the scraper and then schedule the batch processor.

Typical production flow:

1. Load the environment variables.
2. Do an `npm install`.
3. Run `npx tsx scraper/function/productBatchProcessor.ts ` on a schedule.

Example cron job:
Please have in mind that tenants may apply restrictions if too many request are run at the same time

```cron
0 * * * * cd /path/to/Scoopy  npx tsx scraper/function/productBatchProcessor.ts 
```

Use the scheduler that fits your deployment style best, such as `cron`, a systemd timer, a container job, or a platform scheduler. The important part is that the batch processor runs in an environment where the database credentials and Playwright runtime are available.

## Product Notes Template

Use this section to document product-specific behavior, edge cases, or search hints you discover later.

| Product | Tenant | Identifier used | Search notes | Special cases |
| --- | --- | --- | --- | --- |
| Add your product here | Add tenant | Add SSN / reference | Add how to find it | Add exceptions |

## Troubleshooting

- If the scraper says the ASIN or SSN is missing, confirm the identifier exists in `providers_products`.
- If the tenant site changes its HTML, the selectors in the corresponding tenant guide will need an update.
- If the browser cannot connect to PostgreSQL, verify the `PG*` environment variables and the database network access.
- If logs do not appear in a file, confirm `SCRAPER_LOG_FILE` points to a writable path.
