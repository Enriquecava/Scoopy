# v0.4.0 Release Notes (Prerelease)

**Release Date:** January 1, 2027
**Release Type:** Prerelease

> **Prerelease:** This release is for testing and is not a stable production
> release. Back up the database before upgrading. Deploy the API, frontend,
> scraper, verifier, and egress proxy together.

## Overview

This release adds a refreshed Scoopy experience for product discovery and
administration, strengthens product verification and enrichment, and prepares
an automated production deployment flow.

## Highlights

### Product discovery and administration

- Redesigned the login, home, product list, product detail, and administration
  screens, with responsive layouts and updated English and Spanish
  translations.
- Added product search and improved catalog and provider-offer management.
- Improved product details with presentation-aware provider offers and
  price-history views.
- Added a dashboard view for recent price drops.

### Product verification and enrichment

- Improved the add-product flow to verify product names and brands before
  creation, extract product metadata, and navigate to the created product.
- Added support for repeated provider-product verification and expanded
  product-page metadata extraction across Amazon, Carrefour, Druni, El Corte
  Inglés, and Primor.
- Improved screenshot capture in the product-verification flow.

### Reliability and quality

- Fixed stale product details after navigating between products.
- Fixed a verifier Chromium-process leak when browser launch exceeds its
  deadline.
- Fixed production deployment to use the commit-tagged GHCR scraper image for
  the verifier instead of trying to pull a local `scoopy-scraper` image.
- Added focused frontend and API tests, plus lint and TypeScript checks for
  the frontend and scraper.

## API and Data Changes

- Added the dashboard endpoint for recent price drops.
- Updated catalog and product endpoints to support the new discovery,
  administration, and verification flows.
- Added brand-name data to product-verification items.
- Apply database migrations during deployment. Back up the database first and
  review the existing migration guidance when upgrading older installations.

The frontend, API, scraper, verifier, and egress proxy should be upgraded
together so their product-verification and metadata contracts stay aligned.

## Deployment Notes

- A push to `main` runs CI. After a successful CI run, the deployment workflow
  builds and publishes the API, frontend, scraper, and egress-proxy images, and
  deploys the tested commit to the production server.
- Before enabling automated deployment, configure the GitHub Actions
  variables `VITE_API_URL` and `DEPLOY_PATH`, allow the workflow to access the
  GHCR packages, and configure the production self-hosted runner with the
  `scoopy-production` label.
- Keep the required production settings in the deployment directory's `.env`.
  See the root [deployment guide](README.md#automated-deployment) for the full
  setup and rollback instructions.
- CI runs frontend tests/build and API tests. It does not run the scraper test
  suite.

## Validation Checklist

- [ ] Back up the production database and verify the backup.
- [ ] Apply database migrations and confirm API health.
- [ ] Verify product search, catalog administration, and product details.
- [ ] Exercise product verification and enrichment for supported providers.
- [ ] Check recent price drops and price-history views.
- [ ] Confirm the CI run passes and verify the deployed image SHA.

## Version History

- `v0.4.0` — Prerelease (January 1, 2027)
- `v0.3.0-rc.2` — Release Candidate (December 7, 2026)
- `v0.3.0-rc.1` — Product presentations and provider listings (November 10, 2026)
- `v0.2.7-rc.1` — Previous prerelease
