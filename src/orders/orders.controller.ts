import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { OrdersService } from './orders.service.js';

@Controller('orders')
@ApiTags('Orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get(':orderId')
  @ApiOperation({ summary: 'Find an order by ID across all shards' })
  @ApiParam({ name: 'orderId', format: 'uuid', example: '550e8400-e29b-41d4-a716-446655440000' })
  @ApiOkResponse({
    description: 'Order and shard that contains it.',
    schema: {
      type: 'object',
      properties: {
        order: {
          type: 'object',
          properties: {
            orderId: {
              type: 'string',
              format: 'uuid',
              example: '550e8400-e29b-41d4-a716-446655440000',
            },
            customerId: { type: 'string', example: 'CUST-0001' },
            orderDate: { type: 'string', format: 'date-time' },
            orderAmount: { type: 'string', example: '125.50' },
            status: { type: 'string', example: 'pending' },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        shard: { type: 'integer', example: 2 },
      },
    },
  })
  @ApiNotFoundResponse({ description: 'Order not found.' })
  getById(@Param('orderId') orderId: string) {
    if (!orderId.trim()) throw new BadRequestException('orderId is required');
    return this.orders.getById(orderId);
  }

  @Get()
  @ApiOperation({ summary: "List a customer's orders from its routed shard" })
  @ApiQuery({ name: 'customerId', required: true, example: 'CUST-0001' })
  @ApiQuery({ name: 'limit', required: false, example: 50, schema: { default: 50, maximum: 100 } })
  @ApiQuery({ name: 'offset', required: false, example: 0, schema: { default: 0, minimum: 0 } })
  @ApiOkResponse({
    description: 'Matching orders and pagination metadata.',
    schema: {
      type: 'object',
      properties: {
        data: { type: 'array', items: { type: 'object' } },
        meta: {
          type: 'object',
          properties: {
            customerId: { type: 'string' },
            shard: { type: 'integer' },
            count: { type: 'integer' },
            limit: { type: 'integer' },
            offset: { type: 'integer' },
          },
        },
      },
    },
  })
  listByCustomer(
    @Query('customerId') customerId: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 50,
    @Query('offset', new ParseIntPipe({ optional: true })) offset = 0,
  ) {
    if (!customerId?.trim()) {
      throw new BadRequestException('customerId query parameter is required');
    }
    if (limit < 1 || limit > 100 || offset < 0) {
      throw new BadRequestException('limit must be 1-100 and offset must be non-negative');
    }
    return this.orders.listByCustomer(customerId, limit, offset);
  }
}
