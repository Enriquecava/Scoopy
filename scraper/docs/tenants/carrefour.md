# Carrefour Tenant Guide

This guide documents selectors checked against Carrefour's live supermarket
storefront.

## Search Flow

Carrefour verification uses the product reference in `providers_products.ssn`.

1. Open `https://www.carrefour.es/` and reject the cookie prompt.
2. Click `#search-input` to reveal the active search field.
3. Fill `input[type="search"]` with the stored reference and submit the search.
4. Capture the first matching result card, then open its product link.
5. Read the title, brand and product screenshot from the detail page.

Live selectors observed:

- Search trigger: `#search-input`
- Active search field: `input[type="search"]`
- Search button: `[data-test="search-button"]`
- Result price: `[data-test="result-current-price"]`
- Result card: the result price's ancestor `article`

## Product Metadata

On the tested product page:

- Title: `h1`
- Brand detail row: `.nutrition-more-info__container` containing
  `p.info-title` equal to `Marca`, then its `p.info-txt`
- JSON-LD fallback: schema.org `Product.name`, `Product.brand.name` and `Product.sku`

Validated against the Dodot Sensitive T3+ listing:

- Product URL: `https://www.carrefour.es/supermercado/panales-dodot-sensitive-t3-7-11-kg-56-ud/R-prod1000510/p`
- Search SKU: `0780540000`
- Product name: `Pañales Dodot Sensitive T3+ (7-11 kg.) 56 ud.`
- Carrefour's brand field: `DODOT SENSITIVE EXTRA`, mapped to the catalog brand `Dodot`

## Price Scraping

The current price continues to come from `[data-test="result-current-price"]`.
