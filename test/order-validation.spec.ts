import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertRequiredColumns,
  parseTimestamp,
  validateOrderRow,
} from '../src/orders/order-validation.js';

test('normalizes assessment header typo and validates an order', () => {
  assert.deepEqual(
    assertRequiredColumns(['order_id', 'customer_id', 'order_date', 'order_amout', 'status']),
    ['order_id', 'customer_id', 'order_date', 'order_amount', 'status'],
  );
  assert.deepEqual(
    validateOrderRow({
      order_id: '550e8400-e29b-41d4-a716-446655440000',
      customer_id: 'customer-1',
      order_date: '2025-01-02T03:04:05Z',
      order_amount: '19.95',
      status: 'pending',
    }),
    {
      valid: true,
      order: {
        orderId: '550e8400-e29b-41d4-a716-446655440000',
        customerId: 'customer-1',
        orderDate: '2025-01-02T03:04:05.000Z',
        orderAmount: '19.95',
        status: 'pending',
      },
    },
  );
});

test('rejects malformed amounts and impossible dates', () => {
  assert.equal(parseTimestamp('2025-02-30'), null);
  const result = validateOrderRow({
    order_id: '550e8400-e29b-41d4-a716-446655440000',
    customer_id: 'customer-1',
    order_date: '2025-02-30',
    order_amount: '-1.00',
    status: 'pending',
  });

  test('rejects a non-UUID order id', () => {
    const result = validateOrderRow({
      order_id: 'ORD-000001',
      customer_id: 'customer-1',
      order_date: '2025-01-02T03:04:05Z',
      order_amount: '19.95',
      status: 'pending',
    });

    assert.equal(result.valid, false);
    if (!result.valid) {
      assert.deepEqual(result.issues, [{ field: 'order_id', message: 'must be a valid UUID' }]);
    }
  });

  assert.equal(result.valid, false);
  if (!result.valid) {
    assert.deepEqual(
      result.issues.map(({ field }) => field),
      ['order_date', 'order_amount'],
    );
  }
});
