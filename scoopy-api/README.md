# Scoopy API

Backend API for Scoopy, built with Ruby on Rails.

This service provides:

- User authentication with Devise + JWT
- Product CRUD
- Product search by name
- Product price history retrieval
- Product scraper incidents retrieval

## Why Rails + Devise JWT

We use Rails to move quickly with strong conventions and PostgreSQL integration. For authentication, we use Devise with `devise-jwt` so clients can authenticate through bearer tokens in stateless API requests.

## Tech Stack

- Ruby on Rails `~> 8.1.3`
- PostgreSQL
- Devise + devise-jwt
- Solid Queue
- Rack CORS

## Project Structure

```text
scoopy-api/
  app/
    controllers/
      application_controller.rb
      products_controller.rb
      users/
        registrations_controller.rb
        sessions_controller.rb
    models/
      user.rb
      product.rb
      provider.rb
      providers_product.rb
      price_history.rb
      scraper_incident.rb
      jwt_denylist.rb
    serializers/
      user_serializer.rb
  config/
    routes.rb
    initializers/
      devise.rb
      cors.rb
  db/
    migrate/
    schema.rb
  bin/
    setup
    rails
    rubocop
    brakeman
    bundler-audit
    ci
```

## Setup

### Prerequisites

- Ruby compatible with Rails `~> 8.1.3`
- Bundler
- PostgreSQL running locally

### Install Dependencies

```bash
cd scoopy-api
bundle install
```

### Database

```bash
bundle exec rails db:create db:migrate
```

If the database already exists:

```bash
bundle exec rails db:migrate
```

### Start the API and Solid Queue

The API and Solid Queue must run as two processes. The API accepts verification requests, while Solid Queue processes the scraper jobs asynchronously. Keep both terminals running.

From the `scoopy-api` directory, start the Rails API in the first terminal:

```bash
RAILS_ENV=production bundle exec rails s
```

Then start Solid Queue in a second terminal.

On Linux:

```bash
RAILS_ENV=production bundle exec rails solid_queue:start
```

On macOS, use async supervisor mode to avoid Ruby `fork` crashes:

```bash
SOLID_QUEUE_SUPERVISOR_MODE=async \
RAILS_ENV=production bundle exec rails solid_queue:start
```

Do not start only the Rails process. Without Solid Queue, verification requests return `202 Accepted` but remain pending because the scraper jobs are not processed.

For container deployments, `bin/docker-entrypoint` runs `solid_queue:prepare` automatically after `db:prepare`, so the `solid_queue_*` tables are created before the server starts. The production Kamal configuration runs Solid Queue inside Puma with `SOLID_QUEUE_IN_PUMA=true`.

Default URL: `http://localhost:3000`

## Environment and Configuration

- JWT secret is configured in this order:
  - `Rails.application.credentials.devise_jwt_secret_key`
  - `DEVISE_JWT_SECRET_KEY`
  - `Rails.application.secret_key_base`
- CORS currently allows frontend local origins:
  - `http://localhost:5137`
  - `http://127.0.0.1:5137`
  - `http://localhost:5173`
  - `http://127.0.0.1:5173`
- `Authorization` header is exposed in CORS.

## Authentication and Users

User auth uses Devise JSON controllers under `users/`.

### Register User

- `POST /users`

Request example:

```json
{
  "user": {
    "email": "user@example.com",
    "password": "password123",
    "password_confirmation": "password123"
  }
}
```

Success response (`201 Created`):

```json
{
  "message": "User created successfully",
  "user": {
    "id": 1,
    "email": "user@example.com"
  }
}
```

### Sign In

- `POST /users/sign_in`

Request example:

```json
{
  "user": {
    "email": "user@example.com",
    "password": "password123"
  }
}
```

Success response (`200 OK`):

```json
{
  "user": {
    "id": 1,
    "email": "user@example.com"
  },
  "token": "<jwt-token>"
}
```

### Sign Out

- `DELETE /users/sign_out`
- Requires bearer token.
- Success response: `204 No Content`

### JWT Behavior

- Token dispatch on `POST /users/sign_in`
- Token revocation on `DELETE /users/sign_out`
- Expiration: 24 hours
- Revoked tokens are stored in `jwt_denylist`

## Authorization

All product endpoints require authentication via:

```http
Authorization: Bearer <jwt-token>
```

In controller terms, `ProductsController` is protected with `authenticate_user!`.

## API Routes

Defined in `config/routes.rb`:

- `POST /users`
- `POST /users/sign_in`
- `DELETE /users/sign_out`
- `GET /products`
- `GET /products/:id`
- `POST /products`
- `PATCH /products/:id`
- `PUT /products/:id`
- `DELETE /products/:id`
- `GET /products/:id/price_history`
- `GET /products/:id/incidents`
- `GET /dashboard/recent_price_drops`
- `POST /product_identifications`
- `GET /product_identifications/:id`

## Dashboard Endpoint

### GET /dashboard/recent_price_drops

Returns up to three most recent product price decreases. A decrease is detected by comparing consecutive observations for the same provider listing, presentation, and currency. Only the most recent decrease for each product is included. This endpoint requires authentication.

Each result includes product, brand, category, provider, previous and current price, currency, change time, and percentage decrease.

## Product Endpoints

### GET /products

Returns one page of products with their category and brand:

```json
{
  "products": [
    {
      "id": "6557acf5-4087-4e67-afe5-6ec343ba4ad4",
      "name": "prueba1",
      "brand": { "id": 2, "name": "Marca" },
      "category": { "id": 4, "name": "Higiene" }
    }
  ],
  "pagination": {
    "page": 1,
    "per_page": 24,
    "total_count": 1,
    "total_pages": 1
  }
}
```

Supported query params:

- `filter`: case-insensitive partial match against product name
- `category_id`: filter by category
- `brand_id`: filter by brand
- `page`: 1-based page number (default `1`)
- `per_page`: page size (default `24`, maximum `100`)

Products are returned in case-insensitive alphabetical order, with the product ID as a stable tiebreaker. The pagination object reports the current page, page size, total matching products, and total pages.

Search behavior:

- Trimmed before use
- Case-insensitive match using `ILIKE`
- Safe wildcard handling with SQL-like escaping

Example:

- `GET /products?filter=gel&category_id=4&page=1&per_page=24`

Unsupported params behavior:

- Any query key outside the supported list returns `400 Bad Request` with:

```json
{
  "error": "unsupported parameter"
}
```

Invalid page sizes, page numbers, category IDs, or brand IDs return `400 Bad Request`.

### GET /categories

Returns the category catalog ordered by name. Each category includes `id`, `name`, and `product_count`.

### GET /products/:id

Returns a single product plus `providers_products`:

```json
{
  "id": "6557acf5-4087-4e67-afe5-6ec343ba4ad4",
  "name": "prueba1",
  "providers_products": [
    {
      "id": 1,
      "ssn": "ABC123",
      "provider_name": "Provider A"
    }
  ]
}
```

### POST /products

Creates product and nested provider links:

```json
{
  "product": {
    "name": "prueba1",
    "providers_products_attributes": [
      {
        "ssn": "ABC123",
        "provider_id": 1
      }
    ]
  }
}
```

### PATCH /products/:id

Partial update.

- Updates provided fields.
- Can append or modify nested `providers_products_attributes`.
- Does not automatically clear existing nested rows.

### PUT /products/:id

Replace-style update for nested providers.

- Existing `providers_products` are cleared before update.
- Send the full desired nested state in request body.

### DELETE /products/:id

Deletes product and dependent records:

- `providers_products`
- `price_histories`

### GET /products/:id/price_history

Optional `period` parameter limits returned prices. Supported values are `15_days` (default), `1_month`, `3_months`, `1_year`, and `all`.

Returns product identity and sorted history for the selected period (newest first):

```text
GET /products/:id/price_history?period=3_months
```

`latest_prices` contains the newest price per listing and presentation regardless of the selected period, so product offer cards can keep showing the current price.

```json
{
  "id": "6557acf5-4087-4e67-afe5-6ec343ba4ad4",
  "name": "prueba1",
  "price_history": [
    {
      "price": 9.92,
      "currency": "EUR",
      "created_at": "2026-07-05T14:05:30.310Z",
      "provider_name": "Provider A"
    }
  ]
}
```

### GET /products/:id/incidents

Returns open scraper incidents for the product (newest first):

```json
[
  {
    "id": 1,
    "product_id": "6557acf5-4087-4e67-afe5-6ec343ba4ad4",
    "provider_id": 1,
    "status": "open",
    "created_at": "2026-08-08T10:00:00.000Z",
    "updated_at": "2026-08-08T10:00:00.000Z",
    "provider_name": "Provider A"
  }
]
```

## Product Identifier Lookup

Authenticated users can submit a product URL from a supported provider and have
the scraper extract its SKU and variants asynchronously. The product URL must
use HTTPS and belong to the selected provider's domain.

### POST /product_identifications

Submit one URL:

```json
{
  "provider_id": 1,
  "url": "https://www.amazon.es/dp/example"
}
```

Provider IDs come from `GET /providers`; the seeded IDs are Amazon `1`,
Carrefour `2`, Primor `3`, Druni `4`, and El Corte Inglés `5`.

The API responds with `202 Accepted` and an identification ID:

```json
{
  "id": 42,
  "status": "pending"
}
```

Submit multiple URLs in one batch (up to seven items):

```json
{
  "items": [
    { "provider_id": 1, "url": "https://www.amazon.es/dp/example-a" },
    { "provider_id": 2, "url": "https://www.carrefour.es/product/example-b" }
  ]
}
```

The accepted response contains a `batch_id` and per-item IDs, statuses, and
validation errors. Invalid items do not prevent valid items in the same batch
from being queued. A user may submit up to five batches per minute and can
have only one identification in progress at a time.

```json
{
  "batch_id": "d4a9d8c6-7b6f-4dc8-830d-0dcf47c4c51d",
  "items": [
    { "index": 0, "provider_id": 1, "id": 42, "status": "pending" },
    { "index": 1, "provider_id": 2, "id": 43, "status": "pending" }
  ]
}
```

### GET /product_identifications/:id

Poll an identification owned by the authenticated user. Status is `pending`,
`processing`, `completed`, or `failed`. A completed response includes
`identifiers`, an array of `{ "variante": "...", "sku": "..." }` values (the
variant may be `null`); a failed response includes an `error` code. IDs owned
by another user or not found return `404`.

The browser worker is an internal service. Set the same private
`SCRAPER_INTERNAL_TOKEN` for the API and verifier, and configure
`SCRAPER_IDENTIFIER_URL` to the verifier's `/identify` endpoint. In Docker,
identifier browser traffic is routed through the private egress proxy; do not
expose the verifier or proxy ports publicly. See the [scraper identifier
lookup guide](../scraper/README.md#product-identifier-lookup) for provider and
network details.

## Data Model Summary

- `Product` has many `providers_products` and `price_histories`.
- `Provider` has many `providers_products`.
- `ProvidersProduct` belongs to `product` and `provider`.
- `PriceHistory` belongs to `product` and `provider` (foreign key `provider_id`).
- `ScraperIncident` belongs to `product` and `provider`; tracks scraper health per pair with `status` (`open`/`resolved`).
- `ProductIdentification` belongs to a user and provider; its URL lookup results are processed asynchronously.
- `User` authenticates with Devise JWT and uses `JwtDenylist` for revocation.

## Example Authenticated Requests

Sign in and store token:

```bash
TOKEN=$(curl -s -X POST http://localhost:3000/users/sign_in \
  -H "Content-Type: application/json" \
  -d '{"user":{"email":"user@example.com","password":"password123"}}' | jq -r '.token')
```

List products:

```bash
curl -X GET http://localhost:3000/products \
  -H "Authorization: Bearer $TOKEN"
```

Search products:

```bash
curl -X GET "http://localhost:3000/products?filter=gel&page=1&per_page=24" \
  -H "Authorization: Bearer $TOKEN"
```

## Contributing

### 1. Create a Branch

From repository root:

```bash
git checkout -b <type>/<short-description>
```

Example:

```bash
git checkout -b feat/products-search-docs
```

### 2. Make and Validate Changes

Inside `scoopy-api/`:

```bash
bundle exec rails test
bin/rubocop
bin/brakeman --quiet --no-pager --exit-on-warn --exit-on-error
bin/bundler-audit
```

Or run the full project CI script:

```bash
bin/ci
```

### 3. Keep Documentation Updated

If behavior changes, update:

- Endpoint docs
- Request/response examples
- Authentication notes
- CORS or env var notes

### 4. Open Pull Request

PR should include:

- Clear summary of changes
- Any API contract changes
- Testing evidence (commands run + results)
- Migration notes if schema changed

## Pull Request Checklist (API)

- [ ] Branch is up to date with `dev`
- [ ] `bundle exec rails test` passes
- [ ] `bin/rubocop` passes
- [ ] `bin/brakeman --quiet --no-pager --exit-on-warn --exit-on-error` passes
- [ ] `bin/bundler-audit` passes
- [ ] `bin/ci` passes (recommended)
- [ ] Endpoints and examples in this README are updated
- [ ] Auth-protected routes were tested with and without token
- [ ] Product search (`GET /products?filter=...`) was verified manually

## Notes

- API responses are JSON by default in the documented routes.
- `provider_id` in nested product payloads must exist in `providers`.
- This service is API-first and intended to be consumed by frontend and/or automation clients.
