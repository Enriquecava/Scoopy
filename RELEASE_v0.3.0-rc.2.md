# v0.3.0-rc.2 Release Notes (Prerelease)

**Release Date:** December 7, 2026
**Release Type:** Release Candidate (Prerelease)

> **Prerelease:** This candidate is for testing and is not a stable production
> release. Back up the database before upgrading. Deploy the API, frontend,
> scraper, verifier, and egress proxy together.

## Overview

This release builds on the product-presentation model from `v0.3.0-rc.1`. It
adds URL-based product identifier lookup, a redesigned product discovery and
detail experience, normalized price comparisons, and improved scraper
diagnostics.

## New Features

### Product identifier lookup

- Start an asynchronous lookup by pasting a supported provider's product URL;
  the product creation flow can submit up to seven URLs in one batch.
- Return extracted SKUs and variants for use when adding or enriching products.
- The API validates HTTPS URLs against the selected provider and limits lookup
  submissions. Lookup states and per-item errors are available through the API.
- Identifier extraction is supported for Amazon, Carrefour, Druni, El Corte
  Inglés, and Primor.

### Product discovery and price history

- The product list supports searching by name and filtering by brand or
  category, with refreshed responsive layouts and product cards.
- Product details organize provider offers by presentation and show normalized
  prices when units are comparable.
- Price history can be viewed over 15 days, one month, three months, one year,
  or all available data. Charts downsample large histories for display.
- Unit measures now carry normalization dimensions, conversion factors, and
  normalized units to support per-unit comparisons.

### Scraper diagnostics and verification

- Failed scraper, verifier, and identifier browser runs save diagnostic
  screenshots before closing the browser.
- Error screenshots older than seven days are cleaned up during worker runs.
- Identifier browser traffic is routed through a private egress proxy, which
  prevents direct access to private and reserved destinations.

### Quality checks and interface updates

- Pull requests run frontend tests/build and backend tests in GitHub Actions.
- Product, login, and catalog screens received usability and responsive-design
  improvements, with English and Spanish translations updated.

## API and Data Changes

- Added authenticated `POST /product_identifications` and
  `GET /product_identifications/:id` endpoints. Requests may be submitted
  individually or in batches of up to seven URLs; see the [API documentation](scoopy-api/README.md#product-identifier-lookup)
  for request and response examples, limits, and configuration.
- Added `product_identifications` records and batch tracking. Identification
  results now store variant/SKU arrays as JSONB.
- Added normalization metadata to unit measures. Product price-history
  responses include presentation identifiers and latest prices by listing and
  presentation.
- The API and scraper/verifier protocol has changed. Upgrade the API,
  frontend, scraper, verifier, and egress proxy as one release.

## Configuration and Deployment Notes

- Set `SCRAPER_INTERNAL_TOKEN` in `.env` to a private value shared by the API
  and verifier. Docker Compose now requires this setting.
- Configure `SCRAPER_IDENTIFIER_URL` for the API (Docker default:
  `http://verifier:4000/identify`). The verifier uses the private
  `IDENTIFIER_EGRESS_PROXY_URL` proxy configuration provided by Compose.
- Apply database migrations during deployment. Database backup remains
  mandatory, particularly when upgrading from before `v0.3.0-rc.1`, whose
  product-model migration is not safely reversible.
- Do not publish the verifier or egress-proxy ports to the public internet.
- The new CI workflow covers frontend tests/build and backend tests; it does
  not run the scraper test suite.

## Validation Checklist

- [ ] Back up the database and verify the backup before migration.
- [ ] Configure the shared `SCRAPER_INTERNAL_TOKEN`.
- [ ] Build and deploy the API, frontend, scraper, verifier, and egress proxy.
- [ ] Verify database migrations and API health.
- [ ] Exercise URL identification for each supported provider, including a
      multi-URL batch.
- [ ] Check product search, presentation selection, normalized prices, and
      each price-history period.
- [ ] Confirm failure screenshots are written and expire after seven days.

## Version History

- `v0.3.0-rc.2` — Release Candidate (December 7, 2026)
- `v0.3.0-rc.1` — Product presentations and provider listings (November 10, 2026)
- `v0.2.7-rc.1` — Previous prerelease
