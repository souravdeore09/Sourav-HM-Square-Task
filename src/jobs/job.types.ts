import type { IngestionSummary } from '../ingestion/ingestion.service.js';

export type JobStatus = 'queued' | 'processing' | 'completed' | 'failed';

export interface IngestionJob {
  jobId: string;
  gcsObject: string;
  gcsUri: string;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
}

export interface UploadJobStatus {
  jobId: string;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  gcsUri: string;
  createdAt: Date;
  updatedAt: Date;
  summary?: IngestionSummary;
  error?: string;
}
