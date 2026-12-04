import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { parse } from 'csv-parse';
import { pipeline } from 'node:stream/promises';
import { validateOrderRow } from '../src/orders/order-validation.js';

test('sample orders CSV contains 10,000 valid rows', async () => {
  const filePath = fileURLToPath(new URL('../sample-data/orders.csv', import.meta.url));
  let count = 0;

  await pipeline(
    createReadStream(filePath),
    parse({ bom: true, columns: true, trim: true, skip_empty_lines: true }),
    async (records) => {
      for await (const record of records) {
        assert.equal(validateOrderRow(record).valid, true, `row ${count + 1} should be valid`);
        count += 1;
      }
    },
  );

  assert.equal(count, 10_000);
});
