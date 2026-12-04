# Orders ingestion backend

NestJS/Node.js API for streaming CSV orders into application-sharded PostgreSQL and archiving each source file in Google Cloud Storage.

## Requirements

- Node.js 22+
- Docker with Docker Compose (for the four local PostgreSQL shards)
- `gcloud` CLI and a GCS bucket for real GCS uploads

## Local setup

```bash
cp .env.example .env
npm install
docker compose up -d
npm run migrate
npm run start:dev
```

Compose starts only the four PostgreSQL shards, allowing the API to run on the host and use the developer's local ADC credentials. The API listens on `http://localhost:3000`. Apply schema changes with `npm run migrate`; it creates the order table and indexes on every shard, plus the ingestion job queue table on shard 0.

Start the background worker in a second terminal:

```bash
npm run start:worker:dev
```

The worker claims jobs from the queue table on shard 0 using `FOR UPDATE SKIP LOCKED`, processes GCS objects, retries failures up to `WORKER_MAX_ATTEMPTS`, and recovers jobs left processing after a worker crash.

For a production build, run the API with `npm run start:prod` and run the worker as a separate process with `npm run start:worker`.

The PostgreSQL containers use local development credentials from `docker-compose.yml`. Do not reuse those credentials outside local development.

## Google Cloud Storage and ADC

Set `GCS_BUCKET` in `.env` to the bucket name and optionally set `GCP_PROJECT_ID`. Authenticate locally through Application Default Credentials:

```bash
gcloud auth application-default login
```

The identity used by ADC needs permission to create and read objects in the bucket (for example, `roles/storage.objectUser`). On Google Cloud, use the runtime's attached service identity/workload identity instead. The application uses `@google-cloud/storage` without key-file credentials; do not commit ADC files or service account keys.

The API can start before `GCS_BUCKET` is configured, but `POST /upload-orders` returns a clear service-unavailable error until it is set. This lets the database and application code be built and tested independently of bucket provisioning.

The included [Dockerfile](./Dockerfile) builds the API for deployment. In a containerized Google Cloud runtime, ADC should come from the attached workload identity; do not bake credentials into the image.

## API

Interactive API documentation is available at `http://localhost:3000/api/docs` after the server starts. The OpenAPI document is available at `http://localhost:3000/api/docs-json`.

### `POST /upload-orders`

Send a multipart request with one `.csv` file in the `file` field. The endpoint stores the file in GCS, enqueues the work, and returns `202 Accepted` with a job ID:

```bash
curl -X POST http://localhost:3000/upload-orders \
  -F 'file=@./sample-data/orders.csv;type=text/csv'
```

Required columns are `order_id`, `customer_id`, `order_date`, `order_amount`, and `status`. The assessment typo `order_amout` and the header `amount` are accepted as aliases for `order_amount`. Invalid rows are logged and skipped; malformed CSV records are also skipped. File uploads are limited to 50 MB and staged to disk rather than held in memory.

The [sample CSV](./sample-data/orders.csv) contains 10,000 valid, deterministic order rows. Regenerate it with `npm run generate:orders`. After the worker completes, the job-status response should report 10,000 total, valid, and inserted rows on a clean database.

Use [orders-edge-cases.csv](./sample-data/orders-edge-cases.csv) to check duplicate and invalid-row handling; on a clean database, it should report 6 total rows, 4 inserted, 1 duplicate, and 1 rejected.

The source file is streamed to GCS first, then read back by the worker as a stream for parsing. Valid rows are written in batches (default 500) using parameterized PostgreSQL statements and one transaction per shard per batch. Repeated order IDs on their routed shard are ignored, making retries safe.

Other endpoints:

- `GET /upload-jobs/:jobId` returns `queued`, `processing`, `completed`, or `failed` status and the final row counts.
- `GET /orders/:orderId` searches the configured shards.
- `GET /orders?customerId=CUST001&limit=50&offset=0` queries the customer's routed shard.
- `GET /health` checks PostgreSQL connectivity across all shards.

Poll the job endpoint with the `jobId` returned by `POST /upload-orders` to retrieve the final row counts.

### Example CSV

```csv
order_id,customer_id,order_date,order_amount,status
ORD-001,CUST-001,2025-01-15T10:30:00Z,125.50,processing
ORD-002,CUST-001,2025-01-16T12:00:00Z,42.00,shipped
```

## Sharding design

The application hashes the normalized `customer_id` with SHA-256 and maps the first 32 bits modulo the number of configured shard connections. All orders for one customer therefore land on the same PostgreSQL database, and customer queries use only that shard. `SHARD_DATABASE_URLS` defines the shards in routing order; the local Compose setup provides four independent PostgreSQL instances.

Changing the shard count changes modulo assignments. A production reshard should use a migration plan (or a stable virtual-bucket map) to move existing data before changing routing. The schema enforces order ID uniqueness within each shard, not across the whole cluster; the chosen customer key favors customer locality. Cross-shard operations are not globally atomic, so retries use `ON CONFLICT DO NOTHING` and may safely replay committed batches.

## Configuration

See [.env.example](./.env.example). `SHARD_DATABASE_URLS` is a comma-separated list; every URL is one shard. `DB_POOL_SIZE` configures the connection pool per shard and `INGEST_BATCH_SIZE` controls the in-memory write batch.

## Tests and build

```bash
npm test
npm run build
```

Tests cover deterministic shard routing and CSV field/date/amount validation. Database integration requires the local Compose services to be running.
