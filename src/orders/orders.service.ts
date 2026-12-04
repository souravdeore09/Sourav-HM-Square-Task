import { Injectable, NotFoundException } from '@nestjs/common';
import pg from 'pg';
import { DatabaseService, withTransaction } from '../database/database.service.js';
import type { Order, StoredOrder } from './order.types.js';

const ORDER_COLUMNS = 'order_id, customer_id, order_date, order_amount, status, created_at';

interface DatabaseOrder {
  order_id: string;
  customer_id: string;
  order_date: Date;
  order_amount: string;
  status: string;
  created_at: Date;
}

function toOrder(row: DatabaseOrder): StoredOrder {
  return {
    orderId: row.order_id,
    customerId: row.customer_id,
    orderDate: row.order_date.toISOString(),
    orderAmount: row.order_amount,
    status: row.status,
    createdAt: row.created_at,
  };
}

@Injectable()
export class OrdersService {
  constructor(private readonly database: DatabaseService) {}

  async insertBatch(orders: Order[]): Promise<number> {
    const grouped = new Map<number, Order[]>();
    for (const order of orders) {
      const shard = this.database.route(order.customerId);
      const group = grouped.get(shard.index) ?? [];
      group.push(order);
      grouped.set(shard.index, group);
    }

    const insertedCounts = await Promise.all(
      [...grouped].map(([shardIndex, shardOrders]) =>
        this.insertShardBatch(shardIndex, shardOrders),
      ),
    );
    return insertedCounts.reduce((total, count) => total + count, 0);
  }

  async getById(orderId: string): Promise<{ order: StoredOrder; shard: number }> {
    const matches = await Promise.all(
      this.database.shards.map(async ({ index, pool }) => {
        const { rows } = await pool.query<DatabaseOrder>(
          `SELECT ${ORDER_COLUMNS} FROM orders WHERE order_id = $1`,
          [orderId],
        );
        return rows[0] ? { order: toOrder(rows[0]), shard: index } : null;
      }),
    );
    const match = matches.find((item) => item !== null);
    if (!match) throw new NotFoundException(`Order ${orderId} was not found`);
    return match;
  }

  async listByCustomer(customerId: string, limit: number, offset: number) {
    const shard = this.database.route(customerId);
    const { rows } = await shard.pool.query<DatabaseOrder>(
      `SELECT ${ORDER_COLUMNS}
       FROM orders
       WHERE customer_id = $1
       ORDER BY order_date DESC, order_id
       LIMIT $2 OFFSET $3`,
      [customerId, limit, offset],
    );
    return {
      data: rows.map(toOrder),
      meta: { customerId, shard: shard.index, count: rows.length, limit, offset },
    };
  }

  async checkShards(): Promise<void> {
    await Promise.all(this.database.shards.map(({ pool }) => pool.query('SELECT 1')));
  }

  private async insertShardBatch(shardIndex: number, orders: Order[]): Promise<number> {
    const shard = this.database.shards[shardIndex];
    if (!shard) throw new Error(`Unknown shard index ${shardIndex}`);

    return withTransaction(shard.pool, async (client: pg.PoolClient) => {
      const { rowCount } = await client.query(
        `INSERT INTO orders (order_id, customer_id, order_date, order_amount, status)
         SELECT input.order_id, input.customer_id, input.order_date, input.order_amount, input.status
         FROM UNNEST(
           $1::varchar[], $2::varchar[], $3::timestamptz[], $4::numeric[], $5::varchar[]
         ) AS input(order_id, customer_id, order_date, order_amount, status)
         ON CONFLICT (order_id) DO NOTHING`,
        [
          orders.map((order) => order.orderId),
          orders.map((order) => order.customerId),
          orders.map((order) => order.orderDate),
          orders.map((order) => order.orderAmount),
          orders.map((order) => order.status),
        ],
      );
      return rowCount ?? 0;
    });
  }
}
