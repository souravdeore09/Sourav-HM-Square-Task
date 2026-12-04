import { Controller, Get, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { OrdersService } from '../orders/orders.service.js';

@Controller('health')
@ApiTags('Health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly orders: OrdersService) {}

  @Get()
  @ApiOperation({ summary: 'Check API and PostgreSQL shard availability' })
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        status: { type: 'string', example: 'ok' },
        database: { type: 'string', example: 'ok' },
      },
    },
  })
  @ApiResponse({ status: 503, description: 'One or more PostgreSQL shards are unavailable.' })
  async check() {
    try {
      await this.orders.checkShards();
      return { status: 'ok', database: 'ok' };
    } catch (error) {
      this.logger.error(
        `Database health check failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      throw new ServiceUnavailableException('Database health check failed');
    }
  }
}
