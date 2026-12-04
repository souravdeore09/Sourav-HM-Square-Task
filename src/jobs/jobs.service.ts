import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import pg from 'pg';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, withTransaction } from '../database/database.service.js';
import type { IngestionSummary } from '../ingestion/ingestion.service.js';
import type { IngestionJob, JobStatus, UploadJobStatus } from './job.types.js';

interface JobRow {
  job_id: string;
  gcs_object: string;
  gcs_uri: string;
  status: JobStatus;
  attempts: number;
  max_attempts: number;
  created_at: Date;
  updated_at: Date;
  total_rows: number | null;
  valid_rows: number | null;
  inserted_rows: number | null;
  duplicate_rows: number | null;
  rejected_rows: number | null;
  last_error: string | null;
}

function toStatus(row: JobRow): UploadJobStatus {
  const status: UploadJobStatus = {
    jobId: row.job_id,
    status: row.status,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    gcsUri: row.gcs_uri,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };

  if (row.total_rows !== null) {
    status.summary = {
      totalRows: row.total_rows,
      validRows: row.valid_rows ?? 0,
      insertedRows: row.inserted_rows ?? 0,
      duplicateRows: row.duplicate_rows ?? 0,
      rejectedRows: row.rejected_rows ?? 0,
    };
  }
  if (row.last_error) status.error = row.last_error;
  return status;
}

@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);
  private readonly queuePool: pg.Pool;

  constructor(
    database: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    const queueShard = database.shards[0];
    if (!queueShard) throw new Error('Shard 0 is required for the ingestion job queue');
    this.queuePool = queueShard.pool;
  }

  async enqueue(jobId: string, gcsObject: string, gcsUri: string): Promise<void> {
    await this.queuePool.query(
      `INSERT INTO ingestion_jobs (job_id, gcs_object, gcs_uri, max_attempts)
       VALUES ($1, $2, $3, $4)`,
      [jobId, gcsObject, gcsUri, this.config.worker.maxAttempts],
    );
    this.logger.log(`Queued ingestion job ${jobId}`);
  }

  async getStatus(jobId: string): Promise<UploadJobStatus> {
    const { rows } = await this.queuePool.query<JobRow>(
      `SELECT job_id, gcs_object, gcs_uri, status, attempts, max_attempts,
              created_at, updated_at, total_rows, valid_rows, inserted_rows,
              duplicate_rows, rejected_rows, last_error
       FROM ingestion_jobs
       WHERE job_id = $1`,
      [jobId],
    );
    const row = rows[0];
    if (!row) throw new NotFoundException(`Upload job ${jobId} was not found`);
    return toStatus(row);
  }

  async claimNext(): Promise<IngestionJob | null> {
    return withTransaction(this.queuePool, async (client) => {
      const staleBeforeMs = this.config.worker.lockTimeoutMs;
      await client.query(
        `UPDATE ingestion_jobs
         SET status = 'failed',
             last_error = 'Worker lease expired after maximum attempts',
             updated_at = now()
         WHERE status = 'processing'
           AND processing_started_at < now() - ($1 * interval '1 millisecond')
           AND attempts >= max_attempts`,
        [staleBeforeMs],
      );

      const { rows } = await client.query<JobRow>(
        `SELECT job_id, gcs_object, gcs_uri, status, attempts, max_attempts,
                created_at, updated_at, total_rows, valid_rows, inserted_rows,
                duplicate_rows, rejected_rows, last_error
         FROM ingestion_jobs
         WHERE (status = 'queued' AND available_at <= now())
            OR (status = 'processing'
                AND processing_started_at < now() - ($1 * interval '1 millisecond')
                AND attempts < max_attempts)
         ORDER BY available_at, created_at
         LIMIT 1
         FOR UPDATE SKIP LOCKED`,
        [staleBeforeMs],
      );
      const job = rows[0];
      if (!job) return null;

      const { rows: claimedRows } = await client.query<JobRow>(
        `UPDATE ingestion_jobs
         SET status = 'processing',
             attempts = attempts + 1,
             processing_started_at = now(),
             updated_at = now(),
             last_error = NULL
         WHERE job_id = $1
         RETURNING job_id, gcs_object, gcs_uri, status, attempts, max_attempts,
                   created_at, updated_at, total_rows, valid_rows, inserted_rows,
                   duplicate_rows, rejected_rows, last_error`,
        [job.job_id],
      );
      const claimed = claimedRows[0];
      if (!claimed) throw new Error(`Could not claim ingestion job ${job.job_id}`);

      return {
        jobId: claimed.job_id,
        gcsObject: claimed.gcs_object,
        gcsUri: claimed.gcs_uri,
        status: claimed.status,
        attempts: claimed.attempts,
        maxAttempts: claimed.max_attempts,
      };
    });
  }

  async complete(jobId: string, summary: IngestionSummary): Promise<void> {
    const result = await this.queuePool.query(
      `UPDATE ingestion_jobs
       SET status = 'completed',
           completed_at = now(),
           updated_at = now(),
           total_rows = $2,
           valid_rows = $3,
           inserted_rows = $4,
           duplicate_rows = $5,
           rejected_rows = $6,
           processing_started_at = NULL
       WHERE job_id = $1 AND status = 'processing'`,
      [
        jobId,
        summary.totalRows,
        summary.validRows,
        summary.insertedRows,
        summary.duplicateRows,
        summary.rejectedRows,
      ],
    );
    if (result.rowCount !== 1) throw new Error(`Could not complete ingestion job ${jobId}`);
  }

  async retryOrFail(job: IngestionJob, error: unknown): Promise<void> {
    const shouldRetry = job.attempts < job.maxAttempts;
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 2000);
    const retryDelayMs = this.config.worker.retryBaseDelayMs * job.attempts;
    const result = await this.queuePool.query(
      `UPDATE ingestion_jobs
       SET status = $2,
           available_at = CASE
             WHEN $2 = 'queued' THEN now() + ($3 * interval '1 millisecond')
             ELSE available_at
           END,
           processing_started_at = NULL,
           updated_at = now(),
           last_error = $4
       WHERE job_id = $1 AND status = 'processing'`,
      [job.jobId, shouldRetry ? 'queued' : 'failed', retryDelayMs, message],
    );
    if (result.rowCount !== 1) {
      throw new Error(`Could not update failed ingestion job ${job.jobId}`);
    }
  }
}
