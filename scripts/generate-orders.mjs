import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const outputPath = process.argv[2]
  ? resolve(process.argv[2])
  : fileURLToPath(new URL('../sample-data/orders.csv', import.meta.url));
const recordCount = 10_000;
const statuses = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];
const startDate = Date.UTC(2025, 0, 1);
const dayMs = 24 * 60 * 60 * 1000;

async function* generateRows() {
  yield 'order_id,customer_id,order_date,order_amount,status\n';

  for (let index = 1; index <= recordCount; index += 1) {
    const orderId = randomUUID();
    const customerId = `CUST-${String(((index - 1) % 2000) + 1).padStart(4, '0')}`;
    const orderDate = new Date(startDate + ((index - 1) % 365) * dayMs).toISOString();
    const amountCents = 1500 + ((index * 7919) % 500_000);
    const amount = `${Math.floor(amountCents / 100)}.${String(amountCents % 100).padStart(2, '0')}`;
    const status = statuses[(index - 1) % statuses.length];

    yield `${orderId},${customerId},${orderDate},${amount},${status}\n`;
  }
}

await mkdir(dirname(outputPath), { recursive: true });
await pipeline(Readable.from(generateRows()), createWriteStream(outputPath));
console.info(`Generated ${recordCount} orders at ${outputPath}`);
