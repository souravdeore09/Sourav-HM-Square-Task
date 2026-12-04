export const APP_CONFIG = Symbol('APP_CONFIG');

export interface AppConfig {
  port: number;
  shardUrls: string[];
  poolSize: number;
  batchSize: number;
  worker: {
    pollIntervalMs: number;
    maxAttempts: number;
    lockTimeoutMs: number;
    retryBaseDelayMs: number;
  };
  gcsBucket?: string;
  gcpProjectId?: string;
}

function positiveInteger(value: string | undefined, name: string, fallback: number): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${name} must be a positive integer`);
  }
  return parsed;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const shardUrls = (env.SHARD_DATABASE_URLS ?? '')
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean);

  if (shardUrls.length === 0) {
    throw new Error('SHARD_DATABASE_URLS must contain at least one PostgreSQL URL');
  }

  return {
    port: positiveInteger(env.PORT, 'PORT', 3000),
    shardUrls,
    poolSize: positiveInteger(env.DB_POOL_SIZE, 'DB_POOL_SIZE', 10),
    batchSize: positiveInteger(env.INGEST_BATCH_SIZE, 'INGEST_BATCH_SIZE', 500),
    worker: {
      pollIntervalMs: positiveInteger(env.WORKER_POLL_INTERVAL_MS, 'WORKER_POLL_INTERVAL_MS', 1000),
      maxAttempts: positiveInteger(env.WORKER_MAX_ATTEMPTS, 'WORKER_MAX_ATTEMPTS', 3),
      lockTimeoutMs: positiveInteger(env.WORKER_LOCK_TIMEOUT_MS, 'WORKER_LOCK_TIMEOUT_MS', 600000),
      retryBaseDelayMs: positiveInteger(env.WORKER_RETRY_BASE_DELAY_MS, 'WORKER_RETRY_BASE_DELAY_MS', 5000),
    },
    gcsBucket: env.GCS_BUCKET?.trim() || undefined,
    gcpProjectId: env.GCP_PROJECT_ID?.trim() || undefined,
  };
}
