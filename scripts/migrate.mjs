import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config();

const connectionStrings = (process.env.SHARD_DATABASE_URLS ?? '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);

if (connectionStrings.length === 0) {
  throw new Error('SHARD_DATABASE_URLS must contain at least one PostgreSQL URL');
}

const schema = await readFile(
  fileURLToPath(new URL('../db/schema.sql', import.meta.url)),
  'utf8',
);
const queueSchema = await readFile(
  fileURLToPath(new URL('../db/queue-schema.sql', import.meta.url)),
  'utf8',
);

await Promise.all(
  connectionStrings.map(async (connectionString, shardIndex) => {
    const pool = new pg.Pool({ connectionString, max: 1 });
    const client = await pool.connect();

    try {
      await client.query('BEGIN');
      await client.query(schema);
      if (shardIndex === 0) await client.query(queueSchema);
      await client.query('COMMIT');
      console.info(`Schema ready on shard ${shardIndex}`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
      await pool.end();
    }
  }),
);
