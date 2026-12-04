import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { IngestionService } from './ingestion.service.js';

@Module({
  imports: [DatabaseModule, StorageModule, OrdersModule],
  providers: [IngestionService],
  exports: [IngestionService],
})
export class IngestionModule {}
