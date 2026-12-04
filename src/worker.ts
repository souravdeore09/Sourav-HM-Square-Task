import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import dotenv from 'dotenv';
import { AppModule } from './app.module.js';
import { WorkerService } from './worker/worker.service.js';

async function bootstrapWorker(): Promise<void> {
  dotenv.config();
  const app = await NestFactory.createApplicationContext(AppModule);
  app.enableShutdownHooks();
  app.get(WorkerService).start();
}

await bootstrapWorker();
