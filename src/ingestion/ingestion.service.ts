import { pipeline } from 'node:stream/promises';
import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { parse, type CsvError, type Info, type Parser } from 'csv-parse';
import { APP_CONFIG, type AppConfig } from '../config.js';
import type { Order } from '../orders/order.types.js';
import {
  assertRequiredColumns,
  validateOrderRow,
  type RowIssue,
} from '../orders/order-validation.js';
import { StorageService } from '../storage/storage.service.js';
import { OrdersService } from '../orders/orders.service.js';

interface ParsedRecord {
  record: Record<string, unknown>;
  info: Info;
}

export interface IngestionSummary {
  totalRows: number;
  validRows: number;
  insertedRows: number;
  duplicateRows: number;
  rejectedRows: number;
}

function createParser(): Parser {
  return parse({
    bom: true,
    trim: true,
    skip_empty_lines: true,
    relax_column_count: false,
    skip_records_with_error: true,
    info: true,
    columns: (headers: string[]) => {
      try {
        return assertRequiredColumns(headers);
      } catch (error) {
        throw new BadRequestException(
          error instanceof Error ? error.message : 'Invalid CSV header',
        );
      }
    },
  });
}

@Injectable()
export class IngestionService {
  private readonly logger = new Logger(IngestionService.name);

  constructor(
    private readonly storage: StorageService,
    private readonly orders: OrdersService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async processObject(objectName: string): Promise<IngestionSummary> {
    const summary: IngestionSummary = {
      totalRows: 0,
      validRows: 0,
      insertedRows: 0,
      duplicateRows: 0,
      rejectedRows: 0,
    };
    const batch: Order[] = [];
    const parser = createParser();

    parser.on('skip', (error: CsvError & { lines?: number }) => {
      summary.totalRows += 1;
      summary.rejectedRows += 1;
      this.logger.warn(`Skipped malformed CSV record near line ${error.lines ?? 'unknown'}`);
    });

    await pipeline(
      this.storage.createReadStream(objectName),
      parser,
      async (records: AsyncIterable<ParsedRecord>) => {
        for await (const { record, info } of records) {
          summary.totalRows += 1;
          const result = validateOrderRow(record);
          if (!result.valid) {
            summary.rejectedRows += 1;
            this.logInvalidRow(info.lines, result.issues);
            continue;
          }

          summary.validRows += 1;
          batch.push(result.order);
          if (batch.length >= this.config.batchSize) {
            summary.insertedRows += await this.orders.insertBatch(batch.splice(0));
          }
        }
      },
    );

    if (batch.length > 0) {
      summary.insertedRows += await this.orders.insertBatch(batch);
    }
    summary.duplicateRows = summary.validRows - summary.insertedRows;
    return summary;
  }

  private logInvalidRow(line: number, issues: RowIssue[]): void {
    this.logger.warn(`Rejected CSV line ${line}: ${issues.map((issue) => `${issue.field} ${issue.message}`).join('; ')}`);
  }
}
