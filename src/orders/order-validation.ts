import type { Order } from './order.types.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDENTIFIER = /^[A-Za-z0-9_-]{1,64}$/;
const AMOUNT = /^\d{1,12}(?:\.\d{1,2})?$/;
const REQUIRED_COLUMNS = ['order_id', 'customer_id', 'order_date', 'order_amount', 'status'];

export interface RowIssue {
  field: string;
  message: string;
}

export type OrderValidation =
  | { valid: true; order: Order }
  | { valid: false; issues: RowIssue[] };

export function normalizeHeader(header: string): string {
  const normalized = header
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[\s-]+/g, '_')
    .toLowerCase();
  if (normalized === 'order_amout' || normalized === 'amount') return 'order_amount';
  return normalized;
}

export function validateOrderRow(record: Record<string, unknown>): OrderValidation {
  const issues: RowIssue[] = [];
  const value = (key: string) =>
    typeof record[key] === 'string' ? record[key].trim() : '';

  const orderId = value('order_id');
  const customerId = value('customer_id');
  const orderDateInput = value('order_date');
  const orderAmount = value('order_amount');
  const status = value('status');

  if (!UUID.test(orderId)) {
    issues.push({ field: 'order_id', message: 'must be a valid UUID' });
  }
  if (!IDENTIFIER.test(customerId)) {
    issues.push({ field: 'customer_id', message: 'must be 1-64 letters, digits, "_" or "-"' });
  }

  const orderDate = parseTimestamp(orderDateInput);
  if (!orderDate) {
    issues.push({ field: 'order_date', message: 'must be a valid ISO date or timestamp' });
  }
  if (!AMOUNT.test(orderAmount)) {
    issues.push({
      field: 'order_amount',
      message: 'must be a non-negative decimal with at most 2 decimal places',
    });
  }
  if (!status || status.length > 32) {
    issues.push({ field: 'status', message: 'must contain 1-32 characters' });
  }

  if (issues.length > 0 || !orderDate) return { valid: false, issues };
  return {
    valid: true,
    order: {
      orderId,
      customerId,
      orderDate: orderDate.toISOString(),
      orderAmount,
      status,
    },
  };
}

export function parseTimestamp(value: string): Date | null {
  const match =
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d{1,6})?)?(Z|[+-]\d{2}:?\d{2})?)?$/i.exec(
      value,
    );
  if (!match) return null;

  const [, year, month, day, hour = '00', minute = '00', second = '00', fraction = '', zone] =
    match;
  const calendar = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (
    Number(year) < 1970 ||
    calendar.getUTCFullYear() !== Number(year) ||
    calendar.getUTCMonth() !== Number(month) - 1 ||
    calendar.getUTCDate() !== Number(day) ||
    Number(hour) > 23 ||
    Number(minute) > 59 ||
    Number(second) > 59
  ) {
    return null;
  }

  let normalizedZone = zone ?? 'Z';
  if (normalizedZone !== 'Z' && !normalizedZone.includes(':')) {
    normalizedZone = `${normalizedZone.slice(0, 3)}:${normalizedZone.slice(3)}`;
  }
  const milliseconds = fraction ? `.${fraction.slice(1).padEnd(3, '0').slice(0, 3)}` : '';
  const parsed = new Date(
    `${year}-${month}-${day}T${hour}:${minute}:${second}${milliseconds}${normalizedZone}`,
  );
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function assertRequiredColumns(headers: string[]): string[] {
  const normalized = headers.map(normalizeHeader);
  const missing = REQUIRED_COLUMNS.filter((column) => !normalized.includes(column));
  if (missing.length > 0) {
    throw new Error(`CSV header is missing required columns: ${missing.join(', ')}`);
  }
  return normalized;
}
