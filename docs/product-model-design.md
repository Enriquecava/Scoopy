# Product presentations and catalogs

Products retain their required name and can optionally reference a brand and a
category. Administrators manage the brand, category and measurement catalogs in
the administration page. Used catalog entries cannot be deleted.

A product has one or more presentations. A presentation can have a positive
quantity (stored in `units`) and a measurement (`unit_measures`), or neither
when the quantity is unknown. Quantities are not inferred from product names.
Administrators manage presentations and provider listings from product detail.
A presentation with listings, prices or incidents cannot be deleted.
If the unknown-quantity presentation is deleted, it is recreated
when a new listing or legacy record needs a default presentation.

Each provider listing has a stable ID and belongs to a presentation. The
provider and SSN combination is unique, but a provider can have several
listings for the same product. Prices and incidents record both the listing and
the presentation. Editing a presentation creates a new presentation, leaving
the original unchanged. Administrators can move each listing separately;
existing prices and incidents remain associated with their original presentation.
Open incidents remain open for their original presentation and can be resolved
by the scraper if the listing returns to that presentation.

## Migration and legacy data

The migration creates an unknown-quantity presentation for each existing
product and assigns existing listings to it. Existing prices and incidents
are matched to listings using both product and provider. Records with no
matching listing retain their product, provider, and unknown presentation, but
have no listing ID. Administrators can associate these records with the
correct listing of the same provider from product detail.

The migration is irreversible because the previous schema cannot represent
multiple listings for one provider and product. Back up the database before
deploying. A rollback after migration requires restoring that backup; keeping
the old product and provider columns does not make the migration reversible.
Deploy the API and scraper together: the old scraper does not write the new
required presentation ID.

## API

- `GET /brands`, `/categories`, `/unit_measures`: authenticated catalog reads.
- `POST`, `PATCH /:id`, `DELETE /:id` on those paths: admin catalog management.
  Unit measures can include `normalization_dimension`, `normalization_factor`,
  and `normalized_unit`. Configure all three together; leave them unset when a
  measure cannot be compared. The factor is the number of comparable units in
  one catalog unit (for example, `g` uses `0.001` to normalize to `kg`, and
  `ml` uses `0.001` to normalize to `L`). Mass normalizes to `kg` and volume
  to `L`. For generic counts, use `unidad`; use a semantic label such as
  `pañal` only for a measure that specifically represents diapers. Count aliases
  such as `ud`, `unidad` and `pañal` are not inferred as equivalent; measures
  used to compare presentations of the same product must explicitly share the
  same normalized label.
  Existing measures remain unconfigured until an admin sets these values.
- `POST /products/:product_id/presentations` and `PATCH` or `DELETE` on
  `/products/:product_id/presentations/:id`: admin presentation management.
  Supply `{ "presentation": { "value": 120, "unit_measure_id": 1 } }`, or
  set both fields to null for an unknown quantity. A PATCH creates a new
  presentation and returns it with HTTP 201; it never changes the original.
- `POST /products/:product_id/provider_listings` and `PATCH` on
  `/products/:product_id/provider_listings/:id`: admin listing management.
- `POST /products/:product_id/provider_listings/:id/legacy/:record_type/:record_id`
  associates an orphan record (`prices` or `incidents`) with a listing from
  the same product and provider.
- Product detail, price-history and incident responses include presentation
  and listing IDs. The product creation payload remains unchanged.
  Product detail and the unit-measure catalog return normalization metadata.
  The frontend divides the package price by the presentation quantity
  converted with the unit measure's factor. It only displays normalized prices
  for fully configured measures and keeps price history scoped to one
  presentation.

The scraper batch processes every listing separately. CLI lookup accepts an SSN
and optionally a provider ID; if an SSN exists at several providers, the
provider ID is required.
