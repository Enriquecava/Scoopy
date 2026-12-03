# Scoopy

<div align="center">

<img src="./assets/logo.png" alt="Scoopy Logo" width="350"/>

**Price tracking platform for product monitoring and history analysis**

Scoopy collects product prices from multiple tenants, stores the historical data in the database, and exposes it through an API that can be consumed by the frontend.

</div>

---

## Overview

Scoopy is split into three main parts:

- [Frontend](frontend/README.md) for the user interface and data visualization.
- [Scoopy API](scoopy-api/README.md) for the Rails backend that exposes product and price history data.
- [Scraper](scraper/README.md) for the Playwright-based automation that collects tenant prices and stores them in PostgreSQL.

Each part has its own README with the detailed setup, structure, and behavior of that subproject.

## Docker and Cloudflare Tunnel

The root `docker-compose.yml` runs the API, frontend, scraper and verifier.
PostgreSQL and Cloudflare Tunnel are external services; the tunnel must already
be running and connected to the external Docker network named by
`TUNNEL_NETWORK_NAME`. Configure the tunnel's public hostnames to route to
`http://frontend:80` and `http://api:3000`, respectively. Neither application
service needs a published host port for that arrangement.

The Compose services use Linux `amd64` images, matching the API's locked
platform and the deployment configuration. An `x86_64` Linux server runs these
natively; an ARM server needs working `amd64` emulation and is not the native
deployment target. Install Docker Engine and a Compose plugin that supports
`include` (Compose 2.20 or newer); the host also needs outbound access to build
images and to reach provider websites.

Copy `example.env` to `.env` and configure the database, Rails secrets,
`TUNNEL_NETWORK_NAME`, `VITE_API_URL` (the public HTTPS API URL), and
`CORS_ALLOWED_ORIGINS` (including the public HTTPS frontend origin). The
frontend URL is compiled into the image, so rebuild it when `VITE_API_URL`
changes. After confirming the external network and tunnel routes:

```bash
docker compose up -d --build
docker compose ps
docker compose logs api scraper
```

The API entrypoint runs `db:prepare` and `solid_queue:prepare` before Puma
starts. The scraper waits for the API health check, so a first batch cannot
run before those preparations finish. If migration fails, the API does not
become healthy and the scraper does not start. Stop any **previously running**
scraper before upgrading the database, back up the database, and deploy the
API and scraper together; startup ordering cannot stop an old container that
is already running. See [product model migration](docs/product-model-design.md)
for the irreversible migration and legacy data behavior.
The scraper and verifier both run an idempotent initialization script for the
shared screenshot volume, using the API's unprivileged UID/GID 1000 so Rails
can read and remove expired screenshots regardless of container startup order.

On Linux, `localhost` inside a container is not the host. For PostgreSQL
running on the Docker host, use `PGHOST=host.docker.internal`: the Compose
configuration maps that name to Docker's host gateway. PostgreSQL must listen
on an address reachable from the Docker bridge networks, and its `pg_hba.conf`
and the host firewall must allow the API and scraper connections. Restrict
access to the required Docker networks; do not expose PostgreSQL publicly.
If PostgreSQL is another container, put it and both clients on a shared Docker
network and set `PGHOST` to its service name instead. The tunnel network must
be a user-defined network shared with the `cloudflared` container so Docker DNS
can resolve `api` and `frontend`.

## What Scoopy Does

At a high level, Scoopy works like this:

1. The scraper reads product identifiers from the database and visits each tenant site.
2. The scraper extracts the current price and stores it in the historical price tables.
3. The API serves the stored products and price history to clients.
4. The frontend presents that information in a user-friendly interface.

The goal is to centralize price monitoring so the project can track changes over time and make the data easy to inspect.

## Project Structure

```text
Scoopy/
├── assets/
├── frontend/
├── scraper/
├── scoopy-api/
└── README.md
```

## Architecture

```mermaid
flowchart LR
    A[Tenant websites] --> B[Scraper]
    B --> C[(PostgreSQL)]
    C --> D[Scoopy API]
    D --> E[Frontend]
    E --> F[Users]
```
## Manual Docker commands

`docker compose up -d --build` above is the recommended deployment path. The
following commands reproduce the runtime setup manually and assume that the
`scoopy-api:latest` and `scoopy-scraper:latest` images have already been built.
The frontend is rebuilt below because `VITE_API_URL` must be embedded during
its build. Start the verifier before the API, then start the scraper after the
API is healthy.

```bash
cd ../Scoopy
source .env
docker network inspect scoopy_backend >/dev/null 2>&1 ||
  docker network create scoopy_backend
docker volume create scoopy_screenshots
docker volume create scoopy_scraper_logs
```

Scoopy Verifier
```bash
docker run -d \
  --name scoopy-verifier \
  --network scoopy_backend \
  --add-host=host.docker.internal:host-gateway \
  -p 4000:4000 \
  -e PGHOST=host.docker.internal \
  -e PGPORT="$PGPORT" \
  -e PGUSER="$PGUSER" \
  -e PGPASSWORD="$PGPASSWORD" \
  -e PGDATABASE="$PGDATABASE" \
  -e VERIFIER_TIMEOUT_MS="${VERIFIER_TIMEOUT_MS:-22000}" \
  -e SCREENSHOT_DIR=/app/tmp/screenshot \
  -e SCREENSHOT_TIMEOUT_MS="${SCREENSHOT_TIMEOUT_MS:-2000}" \
  -v scoopy_screenshots:/app/tmp/screenshot \
  -v scoopy_scraper_logs:/app/logs \
  scoopy-scraper:latest \
  ./docker/start-verifier.sh
```

Scoopy API
```bash
docker run -d \
  --name scoopy-api \
  --network scoopy_backend \
  --add-host=host.docker.internal:host-gateway \
  -p 3000:3000 \
  -e PGHOST=host.docker.internal \
  -e PGPORT="$PGPORT" \
  -e PGUSER="$PGUSER" \
  -e PGPASSWORD="$PGPASSWORD" \
  -e PGDATABASE="$PGDATABASE" \
  -e RAILS_ENV=production \
  -e RAILS_MASTER_KEY="$(cat scoopy-api/config/master.key)" \
  -e CORS_ALLOWED_ORIGINS="$CORS_ALLOWED_ORIGINS" \
  -e SCRAPER_VERIFIER_URL=http://scoopy-verifier:4000/verify \
  -e SOLID_QUEUE_IN_PUMA="$SOLID_QUEUE_IN_PUMA" \
  -e SCREENSHOT_DIRECTORY=/rails/tmp/screenshot \
  -v scoopy_screenshots:/rails/tmp/screenshot \
  scoopy-api:latest
```

Scoopy Scraper
```bash
docker run -d \
  --name scoopy-scraper \
  --network scoopy_backend \
  --add-host=host.docker.internal:host-gateway \
  -e SCRAPER_BATCH_DELAY_MS="${SCRAPER_BATCH_DELAY_MS:-3000}" \
  -e SCRAPER_BATCH_INTERVAL_SECONDS="${SCRAPER_BATCH_INTERVAL_SECONDS:-14400}" \
  -e PLAYWRIGHTHEADLESS=True \
  -e PGHOST=host.docker.internal \
  -e PGPORT="$PGPORT" \
  -e PGUSER="$PGUSER" \
  -e PGPASSWORD="$PGPASSWORD" \
  -e PGDATABASE="$PGDATABASE" \
  -e SCREENSHOT_DIR=/app/tmp/screenshot \
  -e SCREENSHOT_TIMEOUT_MS="${SCREENSHOT_TIMEOUT_MS:-2000}" \
  -v scoopy_screenshots:/app/tmp/screenshot \
  -v scoopy_scraper_logs:/app/logs \
  scoopy-scraper:latest
```

Scoopy Frontend

Vite embeds `VITE_API_URL` during the image build; setting it only on
`docker run` has no effect.

```bash
docker build \
  --build-arg VITE_API_URL="$VITE_API_URL" \
  -t scoopy-frontend:latest \
  frontend

docker run -d \
  --name scoopy-frontend \
  --network scoopy_backend \
  -p 80:80 \
  -p 443:443 \
  scoopy-frontend:latest
```

The scraper and verifier now write failure screenshots to the same
`scoopy_screenshots` volume used by the API. The Rails cleanup job removes PNG
files older than one hour. Inspect the persisted files with:

```bash
docker run --rm -v scoopy_screenshots:/screenshots alpine ls -lt /screenshots
```

## Documentation

For the implementation details of each part, see:

- [Add Product Wizard](docs/add-product-feature.md)
- [Admin Features](docs/admin-feature.md)
- [Frontend README](frontend/README.md)
- [Scoopy API README](scoopy-api/README.md)
- [Scraper README](scraper/README.md)
