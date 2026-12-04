import { Module } from '@nestjs/common';
import { IngestionModule } from '../ingestion/ingestion.module.js';
import { JobsModule } from '../jobs/jobs.module.js';
import { WorkerService } from './worker.service.js';

@Module({
  imports: [IngestionModule, JobsModule],
  providers: [WorkerService],
})
export class WorkerModule {}
