import { Inject, Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import pg from 'pg';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { ShardRouter } from './shard-router.js';

export interface DatabaseShard {
  index: number;
  pool: pg.Pool;
}

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  private readonly logger = new Logger(DatabaseService.name);
  readonly shards: DatabaseShard[];
  readonly router: ShardRouter;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.shards = config.shardUrls.map((connectionString, index) => {
      const pool = new pg.Pool({
        connectionString,
        max: config.poolSize,
        application_name: `orders-shard-${index}`,
        connectionTimeoutMillis: 5000,
        idleTimeoutMillis: 30000,
      });
      pool.on('error', (error) => {
        this.logger.error(`Idle connection error on shard ${index}: ${error.message}`);
      });
      return { index, pool };
    });
    this.router = new ShardRouter(this.shards.length);
  }

  route(customerId: string): DatabaseShard {
    const index = this.router.getShardIndex(customerId);
    const shard = this.shards[index];
    if (!shard) throw new Error(`No database configured for shard ${index}`);
    return shard;
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all(this.shards.map(({ pool }) => pool.end()));
  }
}

export async function withTransaction<T>(
  pool: pg.Pool,
  work: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      throw new AggregateError([error, rollbackError], 'Transaction and rollback both failed');
    }
    throw error;
  } finally {
    client.release();
  }
}
