CREATE TABLE IF NOT EXISTS ingestion_jobs (
    job_id                 UUID         PRIMARY KEY,
    gcs_object             TEXT         NOT NULL,
    gcs_uri                TEXT         NOT NULL,
    status                 VARCHAR(16)  NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
    attempts               INTEGER      NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts           INTEGER      NOT NULL CHECK (max_attempts > 0),
    available_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
    processing_started_at  TIMESTAMPTZ,
    completed_at           TIMESTAMPTZ,
    total_rows             INTEGER,
    valid_rows             INTEGER,
    inserted_rows          INTEGER,
    duplicate_rows         INTEGER,
    rejected_rows          INTEGER,
    last_error             TEXT,
    created_at             TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at             TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ingestion_jobs_queue
    ON ingestion_jobs (available_at, created_at)
    WHERE status IN ('queued', 'processing');
