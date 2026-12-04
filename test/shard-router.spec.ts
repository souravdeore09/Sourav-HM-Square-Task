import assert from 'node:assert/strict';
import test from 'node:test';
import { ShardRouter } from '../src/database/shard-router.js';

test('routes a customer deterministically to an available shard', () => {
  const router = new ShardRouter(4);
  const first = router.getShardIndex('customer-123');

  assert.equal(router.getShardIndex('customer-123'), first);
  assert.ok(first >= 0 && first < 4);
});

test('rejects invalid shard counts and empty customer ids', () => {
  assert.throws(() => new ShardRouter(0), /positive integer/);
  assert.throws(() => new ShardRouter(2).getShardIndex('  '), /customerId is required/);
});
