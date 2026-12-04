import { Inject, Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { IngestionService } from '../ingestion/ingestion.service.js';
import { JobsService } from '../jobs/jobs.service.js';
import type { IngestionJob } from '../jobs/job.types.js';

@Injectable()
export class WorkerService implements OnApplicationShutdown {
  private readonly logger = new Logger(WorkerService.name);
  private running = false;
  private timer?: NodeJS.Timeout;
  private activePoll?: Promise<void>;

  constructor(
    private readonly jobs: JobsService,
    private readonly ingestion: IngestionService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.logger.log('Ingestion worker started');
    this.schedule(0);
  }

  async onApplicationShutdown(): Promise<void> {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    await this.activePoll;
    this.logger.log('Ingestion worker stopped');
  }

  private schedule(delayMs = this.config.worker.pollIntervalMs): void {
    if (!this.running) return;
    this.timer = setTimeout(() => {
      this.activePoll = this.poll();
      this.activePoll.then(
        () => {
          this.activePoll = undefined;
          this.schedule();
        },
        (error: unknown) => {
          this.logger.error(
            `Worker loop failed: ${error instanceof Error ? error.message : String(error)}`,
          );
          this.activePoll = undefined;
          this.schedule();
        },
      );
    }, delayMs);
  }

  private async poll(): Promise<void> {
    try {
      const job = await this.jobs.claimNext();
      if (job) await this.processJob(job);
    } catch (error) {
      this.logger.error(
        `Worker poll failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async processJob(job: IngestionJob): Promise<void> {
    this.logger.log(`Processing upload job ${job.jobId}, attempt ${job.attempts}`);
    try {
      const summary = await this.ingestion.processObject(job.gcsObject);
      await this.jobs.complete(job.jobId, summary);
      this.logger.log(
        `Completed upload job ${job.jobId}: ${summary.insertedRows} inserted, ${summary.rejectedRows} rejected`,
      );
    } catch (error) {
      try {
        await this.jobs.retryOrFail(job, error);
      } catch (updateError) {
        this.logger.error(
          `Could not update failed job ${job.jobId}: ${
            updateError instanceof Error ? updateError.message : String(updateError)
          }`,
        );
      }
      this.logger.error(
        `Upload job ${job.jobId} failed on attempt ${job.attempts}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
