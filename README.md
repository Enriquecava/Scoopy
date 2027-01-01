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

## Pull request checks

Every pull request runs two independent checks: **Frontend tests** and
**Backend tests**.

To prevent merging when a check fails, configure the repository's branch
protection or ruleset to require both checks by name.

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
`include` (Compose 2.20 or newer); the host also needs outbound access to reach
GHCR and provider websites.

Copy `example.env` to `.env` and configure the database, Rails secrets,
`TUNNEL_NETWORK_NAME`, and `CORS_ALLOWED_ORIGINS` (including the public HTTPS
frontend origin). Set the public HTTPS API URL in the Actions variable
`VITE_API_URL`; the deployment workflow compiles it into the frontend image.
After confirming the external network and tunnel routes, use either the
automated deployment or the individual [Docker run scripts](#docker-run-scripts)
below.

Compose also provides `scoopy-*` DNS aliases for the API, frontend, scraper,
verifier, and egress proxy on their respective Docker networks. Keep
`cloudflared` on the tunnel network to resolve the frontend and API aliases.

The API entrypoint runs `db:prepare` and `solid_queue:prepare` before Puma
starts. The scraper waits for the API health check, so a first batch cannot
run before those preparations finish. If migration fails, the API does not
become healthy and the scraper does not start. Stop any **previously running**
scraper before upgrading the database, back up the database, and deploy the
API and scraper together; startup ordering cannot stop an old container that
is already running. See [product model migration](docs/product-model-design.md)
for the irreversible migration and legacy data behavior.
The verifier initializes the shared screenshot volume for the API's
unprivileged UID/GID 1000 so Rails can read and remove expired screenshots.
Keep that volume writable by the verifier during initialization.
Diagnostic screenshots from scraper/verifier failures are written to
`scraper/tmp/error-screenshots` on the host. Each failed scraper retry is
captured before its browser context closes; verifier failures, including
timeouts, are captured before Chromium closes. Images older than seven days
are removed during scraper runs and verifier requests.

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

1. Users find provider product identifiers from a URL or enter an existing provider listing.
2. The API queues verification and identification work for the scraper service.
3. The scheduled scraper reads provider listings, collects prices, and stores price history.
4. The API serves product catalogs, offers, price history, incidents, and recent price drops to the frontend.
5. Administrators manage catalogs, product presentations, and provider listings in the frontend.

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
## Automated deployment

Merges pushed to `main` run the CI workflow. After that run succeeds, the
deployment workflow builds four `linux/amd64` images (API, frontend, scraper,
and egress proxy), publishes each to private GHCR packages with the full commit
SHA and `latest` tags, then deploys that exact SHA on the server. The verifier uses
the scraper image. Production deploys are serialized. The existing scraper is
stopped before the API starts so database migrations finish before a new batch
worker starts.

Configure these repository Actions settings before the first deployment:

- Variable `VITE_API_URL`: public HTTPS API URL compiled into the frontend.
- Variable `DEPLOY_PATH`: absolute path to the deployment directory on the
  server, for example `/opt/scoopy`.

Install a GitHub Actions self-hosted runner on the server, register it to this
repository, and add the custom label `scoopy-production` (the workflow also
requires the default `self-hosted`, `linux`, and `x64` labels). Run the runner
as a service under a dedicated Linux account that can read the deployment
directory and execute Docker commands. The server only needs outbound HTTPS
access to GitHub Actions and GHCR; it needs no inbound SSH port for deployment.
Keep pull request CI on GitHub-hosted runners and do not assign the production
runner to pull request jobs.

The workflow uses its `GITHUB_TOKEN` to publish and to authenticate the server
for private image pulls. Allow GitHub Actions access to the four GHCR packages.
The server's deployment directory needs a production `.env` with the database,
Rails, tunnel network, and scraper settings listed in `example.env`. The
workflow supplies `GHCR_OWNER` from the repository owner when it runs Compose;
set it in `.env` too if you run Compose manually. Existing PostgreSQL and
`cloudflared` stay outside Scoopy's Compose project. The tunnel's Docker network
name must match `TUNNEL_NETWORK_NAME` in `.env`.

Deployments keep Compose volumes and remove only unused images older than seven
days. To roll back, run Compose from the deployment directory with a previous
commit SHA as `IMAGE_TAG`, for example `IMAGE_TAG=<sha> docker compose up -d --wait`;
the matching GHCR image tags must still exist.

## Docker Compose commands

Run these commands from the repository root after configuring `.env` and
confirming that the external tunnel network exists:

```bash
docker compose pull
docker compose up -d --wait
docker compose ps
docker compose logs api verifier scraper frontend
```

Stop the services without deleting the persistent screenshot volume:

```bash
docker compose down
```

## Docker run scripts

These commands run each container individually instead of using Compose. Run
them from the repository root after configuring `.env`. The tunnel network
must already exist, and its name must match `TUNNEL_NETWORK_NAME`. Before
running the commands below, set `SCRAPER_INTERNAL_TOKEN` in `.env` to a
private value (for example, `openssl rand -hex 32`). The verifier is reachable
only over Docker networks; do not publish port 4000 on the host.

Prepare the backend network, shared screenshot volume, and images:

```bash
source .env
mkdir -p scraper/tmp/error-screenshots
docker network inspect scoopy_backend >/dev/null 2>&1 || docker network create scoopy_backend
docker network inspect scoopy_egress >/dev/null 2>&1 || docker network create scoopy_egress
docker network inspect "$TUNNEL_NETWORK_NAME" >/dev/null
docker volume create scoopy_screenshots

docker build --platform linux/amd64 -t scoopy-api:latest ./scoopy-api
docker build --platform linux/amd64 -t scoopy-scraper:latest ./scraper
docker build --platform linux/amd64 \
  -f scraper/docker/egress-proxy/Dockerfile \
  -t scoopy-egress-proxy:latest scraper
docker build --platform linux/amd64 \
  --build-arg VITE_API_URL="$VITE_API_URL" \
  -t scoopy-frontend:latest ./frontend
```

Start the egress proxy first:

```bash
docker run -d \
  --name scoopy-egress-proxy \
  --restart unless-stopped \
  --network scoopy_egress \
  --network-alias egress-proxy \
  scoopy-egress-proxy:latest
```

Start the verifier:

```bash
docker run -d \
  --name scoopy-verifier \
  --restart unless-stopped \
  --network scoopy_backend \
  --add-host=host.docker.internal:host-gateway \
  -e PGHOST="$PGHOST" \
  -e PGPORT="$PGPORT" \
  -e PGUSER="$PGUSER" \
  -e PGPASSWORD="$PGPASSWORD" \
  -e PGDATABASE="$PGDATABASE" \
  -e VERIFIER_PORT=4000 \
  -e VERIFIER_TIMEOUT_MS="${VERIFIER_TIMEOUT_MS:-25000}" \
  -e SCRAPER_INTERNAL_TOKEN="$SCRAPER_INTERNAL_TOKEN" \
  -e IDENTIFIER_EGRESS_PROXY_URL=http://egress-proxy:3128 \
  -e SCREENSHOT_DIR=/app/tmp/screenshot \
  -e ERROR_SCREENSHOT_DIR=/app/tmp/error-screenshots \
  -v scoopy_screenshots:/app/tmp/screenshot \
  -v "$PWD/scraper/tmp/error-screenshots:/app/tmp/error-screenshots" \
  scoopy-scraper:latest ./docker/start-verifier.sh
```

Attach the verifier to the isolated egress network so its browser can
reach the proxy:

```bash
docker network connect scoopy_egress scoopy-verifier
```

Start the API and attach the `api` alias to the tunnel network:

```bash
docker run -d \
  --name scoopy-api \
  --restart unless-stopped \
  --network scoopy_backend \
  --add-host=host.docker.internal:host-gateway \
  -p "${API_PORT:-3000}:3000" \
  --env-file .env \
  -e RAILS_ENV=production \
  -e PORT=3000 \
  -e SOLID_QUEUE_IN_PUMA=true \
  -e SCRAPER_VERIFIER_URL=http://scoopy-verifier:4000/verify \
  -e SCRAPER_IDENTIFIER_URL=http://scoopy-verifier:4000/identify \
  -e SCREENSHOT_DIRECTORY=/rails/tmp/screenshot \
  -v scoopy_screenshots:/rails/tmp/screenshot \
  scoopy-api:latest

docker network connect --alias api "$TUNNEL_NETWORK_NAME" scoopy-api
```

Wait until `curl -fsS "http://127.0.0.1:${API_PORT:-3000}/up"` succeeds before
starting the scraper; this ensures the database and Solid Queue preparations
have finished.

Start the scheduled scraper:

```bash
docker run -d \
  --name scoopy-scraper \
  --restart unless-stopped \
  --network scoopy_backend \
  --add-host=host.docker.internal:host-gateway \
  -e PGHOST="$PGHOST" \
  -e PGPORT="$PGPORT" \
  -e PGUSER="$PGUSER" \
  -e PGPASSWORD="$PGPASSWORD" \
  -e PGDATABASE="$PGDATABASE" \
  -e SCRAPER_BATCH_DELAY_MS="${SCRAPER_BATCH_DELAY_MS:-3000}" \
  -e SCRAPER_BATCH_INTERVAL_SECONDS="${SCRAPER_BATCH_INTERVAL_SECONDS:-14400}" \
  -e PLAYWRIGHTHEADLESS="${PLAYWRIGHTHEADLESS:-True}" \
  -e ERROR_SCREENSHOT_DIR=/app/tmp/error-screenshots \
  -v "$PWD/scraper/tmp/error-screenshots:/app/tmp/error-screenshots" \
  scoopy-scraper:latest
```

Start the frontend on the tunnel network. Nginx listens on container port 80;
HTTPS is terminated by the tunnel. `VITE_API_URL` is supplied at image-build
time above, not when the container starts.

```bash
docker run -d \
  --name scoopy-frontend \
  --restart unless-stopped \
  --network "$TUNNEL_NETWORK_NAME" \
  --network-alias frontend \
  -p "${FRONTEND_PORT:-8080}:80" \
  scoopy-frontend:latest
```

Stop and remove the containers without deleting the screenshot volume:

```bash
docker rm -f scoopy-frontend scoopy-scraper scoopy-api scoopy-verifier scoopy-egress-proxy
```

## Documentation

For the implementation details of each part, see:

- [Add Product Wizard](docs/add-product-feature.md)
- [Admin Features](docs/admin-feature.md)
- [Product presentations and catalogs](docs/product-model-design.md)
- [Logging setup and current destinations](docs/logging-setup.md)
- [Frontend README](frontend/README.md)
- [Scoopy API README](scoopy-api/README.md)
- [Scraper README](scraper/README.md)
- [Verifier guide](scraper/verifier/README.md)
