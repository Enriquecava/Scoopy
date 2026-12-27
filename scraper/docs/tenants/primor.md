# Primor Tenant Guide

This guide documents the Primor selectors checked against the live storefront.

## Search Flow

Primor verification uses the catalog reference stored in `providers_products.ssn`.

1. Open `https://www.primor.eu/es_es/`.
2. Handle the cookie prompt.
3. Fill `[data-test="search-input"]` and submit with `[data-test="search-button"]`.
4. Capture the matching product card and open its `[data-test="result-link"]`.
5. Read the name and brand from the product detail page.

Live selectors observed:

- Search input: `[data-test="search-input"]`
- Search button: `[data-test="search-button"]`
- Product result card: `[data-test="search-grid-result"]`
- Result title/image link: `[data-test="result-link"]`
- Sale price: `[data-test="result-current-price"]`

The numeric suffix in the example URL (`150069`) is a page/product entity ID
and does not return search results. The catalog reference `0TO02343` does return
the example product in Primor search.

## Product Metadata

For `https://www.primor.eu/es_es/clarins-estuche-double-serum-150069.html`,
the live page has:

- Name: `span[data-ui-id="page-title-wrapper"]` (`Estuche Double Serum`)
- Brand: `h1.page-title a[href]` (`Clarins`)
- JSON-LD name and brand: `gs1:productName` and `gs1:brand.gs1:brandName`

The verifier should prefer those focused heading locators and use JSON-LD as a
fallback. The page publishes GTIN `3666057467592`; its search result exposes
catalog id `0TO02343`.

## Price Scraping

The scraper prefers `[data-test="result-current-price"]`, which is the sale
price when present, and falls back to `[class="dfd-card-price"]`.
