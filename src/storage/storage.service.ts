import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { Storage } from '@google-cloud/storage';
import { APP_CONFIG, type AppConfig } from '../config.js';

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly storage: Storage;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    this.storage = new Storage(config.gcpProjectId ? { projectId: config.gcpProjectId } : {});
  }

  get bucketName(): string {
    if (!this.config.gcsBucket) {
      throw new ServiceUnavailableException(
        'GCS_BUCKET is not configured; set it before uploading orders',
      );
    }
    return this.config.gcsBucket;
  }

  async uploadFile(localPath: string, objectName: string): Promise<void> {
    const bucket = this.getBucket();
    await pipeline(
      createReadStream(localPath),
      bucket.file(objectName).createWriteStream({
        resumable: true,
        metadata: { contentType: 'text/csv' },
      }),
    );
    this.logger.log(`Stored gs://${this.config.gcsBucket}/${objectName}`);
  }

  createReadStream(objectName: string): NodeJS.ReadableStream {
    return this.getBucket().file(objectName).createReadStream();
  }

  private getBucket() {
    return this.storage.bucket(this.bucketName);
  }
}
