# Logging in the current development setup

This document describes what Scoopy currently logs in local development and in
the repository's Docker Compose deployment. Docker log capture is configured;
Grafana or Loki ingestion is not configured in this repository.

## Current destinations

| Component | Current output | Format and notes |
| --- | --- | --- |
| Scraper and verifier | Process stdout | Pino JSON. Both use `service: scoopy-scraper`; event names distinguish `scraper.*`, `verifier.*`, `identifier.*`, and `debug.*`. |
| Rails API in development | Rails process output | Development Rails/Semantic Logger output. JSON formatting is only explicitly configured in production. |
| Rails API in production | stdout | Semantic Logger JSON at `RAILS_LOG_LEVEL` (default `info`). Health check requests to `/up` are silenced. |
| Frontend app in development | Browser console | The custom logger prints to the console when Vite runs in development. |
| Frontend app in production | Browser | Warnings and errors attempt to send to `${VITE_API_URL}/api/logs`. There is no Rails route for `/api/logs`, so the API does not store these events. |
| Frontend nginx | Container stdout/stderr | Access logs use nginx combined text format; error logs go to stderr. |

The scraper batch currently runs sequentially. Its logs include batch start and
completion, product price saved, product failure, per-product elapsed time, and
the final batch duration and counts. Scraper, verifier, and identifier code
also write provider-specific start, result, failure, timeout, and screenshot
events. The event names are defined in `scraper/utils/logger.ts`.

The API subscribes to `product_verification.item` and writes each job's
`duration_ms`, `status`, `batch_id`, and `item_id` to its application log. This
is currently a log entry, not a Prometheus metric or a Grafana dashboard.

## Docker log capture

The API, scraper, verifier, egress proxy, and frontend Compose services use the
Docker `json-file` logging driver with a 10 MB file limit and three files of
rotation. This keeps local container logs available and bounded. It does not
send them to a Grafana instance.

View service logs from the repository root:

```bash
docker compose logs -f api scraper verifier
docker compose logs --tail 200 frontend
```

Scraper and verifier output is JSON and can be filtered after removing Compose
prefixes:

```bash
docker compose logs --no-log-prefix scraper \
  | jq 'select(.level >= 40) | {time, event, service, msg}'
```

Do not pipe combined logs from every service directly to `jq`: nginx output and
development-mode Rails output are not guaranteed to be JSON.

## Scraper log fields and redaction

Pino records contain an ISO timestamp, numeric `level`, `service`, message, and
event-specific fields. The scraper logger redacts keys for passwords, tokens,
cookies, and authorization headers. Rails and nginx use their own formatting
and do not use the Pino redaction configuration.

Failure screenshots are logged as `debug.screenshot.saved` with the filenames
and normalized failure details. The files are stored under
`scraper/tmp/error-screenshots` by default and are separate from successful
verification screenshots.

## Grafana/Loki status

There is no Alloy service, Loki endpoint, Prometheus exporter, or Grafana
dashboard in the current Compose setup. To view logs in Grafana, a collector or
Docker logging driver still needs to be configured for the deployment. The
collector should preserve the container/service name and parse JSON only for
the scraper, verifier, and production API streams.

Frontend application warnings and errors need a working ingestion route or a
browser-side telemetry collector before they can be included in centralized
logs. The current `/api/logs` request is not handled by Rails.

## Related files

- Frontend logger: [`frontend/src/shared/logger.ts`](../frontend/src/shared/logger.ts)
- Scraper and verifier logger: [`scraper/utils/logger.ts`](../scraper/utils/logger.ts)
- Verification job log subscription: [`scoopy-api/config/initializers/product_verification_metrics.rb`](../scoopy-api/config/initializers/product_verification_metrics.rb)
- Production API logging: [`scoopy-api/config/environments/production.rb`](../scoopy-api/config/environments/production.rb)
- Docker Compose logging settings: [`scoopy-api/docker-compose.yml`](../scoopy-api/docker-compose.yml), [`frontend/docker-compose.yml`](../frontend/docker-compose.yml)
- nginx logging: [`frontend/nginx.conf`](../frontend/nginx.conf)
