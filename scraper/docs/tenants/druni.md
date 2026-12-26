# Druni Tenant Guide

This guide documents the Druni selectors checked against the live storefront.

## Search Flow

Druni is searched using the product reference stored in `providers_products.ssn`.

1. Open `https://www.druni.es/`.
2. Reject the cookie prompt and dismiss the optional “Continuar” dialog.
3. Fill `#search` (the live input has `name="q"`).
4. Submit with `Enter`.
5. Select the first product result, excluding brand/category cards.
6. Save the result card screenshot, open its product link, then read the product metadata.

Live selectors observed:

- Search input: `#search`
- Product result card: `.dfd-card-live:has(.dfd-card-type-product)`
- Product link: `.dfd-card-link[href]`
- Product heading: `h1 .flex.gap-2`
- Brand link in heading: `h1 a[href*="marcas/"]`

## Product Metadata

Druni product pages expose schema.org JSON-LD. Single products use `Product` with
`name`, `brand.name`, and `sku`. Configurable products can use `ProductGroup`
with variant SKUs in `hasVariant`; the verifier selects the matching variant
name when its SKU matches the searched reference. The visible heading and brand
link are fallbacks.

Validated live against:

- Product URL: `https://www.druni.es/a-game-10-geek-gorgeous-serum-facial-01-retinal`
- SKU: `1457538`
- Extracted product name: `A-Game 10`
- Extracted brand: `GEEK & GORGEOUS`

## Price Scraping

The existing price selectors remain:

- Sale price: `.dfd-card-price.dfd-card-price--sale`
- Regular price: `.dfd-card-price`
