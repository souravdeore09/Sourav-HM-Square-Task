import { createReadStream } from 'node:fs';
import { rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { JobsService } from '../jobs/jobs.service.js';
import { StorageService } from '../storage/storage.service.js';

@Injectable()
export class UploadsService {
  private readonly logger = new Logger(UploadsService.name);

  constructor(
    private readonly storage: StorageService,
    private readonly jobs: JobsService,
  ) {}

  async uploadAndQueue(file: Express.Multer.File): Promise<{
    status: 'queued';
    jobId: string;
    gcsUri: string;
    statusUrl: string;
  }> {
    if (file.size === 0) throw new BadRequestException('Uploaded CSV file is empty');
    const jobId = randomUUID();
    const safeFilename = path.basename(file.originalname).replace(/[^A-Za-z0-9._-]/g, '_');
    const objectName = `orders/${new Date().toISOString().slice(0, 10)}/${jobId}/${safeFilename}`;
    const started = Date.now();

    try {
      this.logger.log(`Starting GCS upload for ${safeFilename}`);
      await this.storage.uploadFile(file.path, objectName);
      this.logger.log(`GCS upload finished for ${objectName}`);

      const gcsUri = `gs://${this.storage.bucketName}/${objectName}`;
      await this.jobs.enqueue(jobId, objectName, gcsUri);
      this.logger.log(`Upload job ${jobId} queued`);
      return {
        status: 'queued',
        jobId,
        gcsUri,
        statusUrl: `/upload-jobs/${jobId}`,
      };
    } catch (error) {
      this.logger.error(
        `Upload/processing failed after ${Date.now() - started}ms: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      throw error;
    } finally {
      await rm(file.path, { force: true }).catch((error: unknown) => {
        this.logger.warn(
          `Could not remove temporary upload ${file.path}: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
      });
    }
  }
}
