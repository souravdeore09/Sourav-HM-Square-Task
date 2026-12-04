import { createHash } from 'node:crypto';

export class ShardRouter {
  constructor(readonly shardCount: number) {
    if (!Number.isInteger(shardCount) || shardCount < 1) {
      throw new Error('shardCount must be a positive integer');
    }
  }

  getShardIndex(customerId: string): number {
    if (!customerId.trim()) throw new Error('customerId is required for shard routing');
    const hash = createHash('sha256').update(customerId).digest();
    return hash.readUInt32BE(0) % this.shardCount;
  }
}
