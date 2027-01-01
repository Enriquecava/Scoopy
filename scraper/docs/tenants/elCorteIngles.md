# El Corte Inglés

This guide covers the current scraper, identifier, and verifier flows for El
Corte Inglés.

## Price scraping and verification

The scraper and verifier open the provider URL stored in `providers.url`,
dismiss the cookie prompt, search using `providers_products.ssn`, and match the
result by that reference. The scraper reads the sale price from the matching
result and converts it to euros. The verifier opens the matched product page
and captures its product image, name, and brand when available.

The main page objects are in `scraper/page/elCorteIngles/`:

- Search input: `#search-bar__input`
- Search button: `[data-synth="LOCATOR_SEARCH_BUTTON"]`
- Result title link: `a.product_preview-title[href*="<reference>"]`
- Sale price: `[aria-label="Precio de venta"]`

## Product identifier lookup

The identifier flow opens the submitted product URL, dismisses the cookie
prompt, opens the product composition details, and extracts the EAN. It returns
one identifier with `variante: null`. If the page does not expose an EAN in
the composition details, identification returns no result.

## Maintenance

Selectors and flows are implemented in:

- `scraper/providers/elCorteIngles.ts`
- `scraper/verifier/elCorteIngles.ts`
- `scraper/identifier/elCorteIngles.ts`
- `scraper/page/elCorteIngles/`

Update this guide when those flows or selectors change.
