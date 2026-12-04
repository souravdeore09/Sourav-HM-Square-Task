import {
  BadRequestException,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFile,
  UseInterceptors,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { diskStorage } from 'multer';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { UploadsService } from './uploads.service.js';

const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024;

@Controller()
@ApiTags('Uploads')
export class UploadsController {
  constructor(private readonly uploads: UploadsService) {}

  @Post('upload-orders')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Upload an orders CSV file and queue it for processing' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    description: 'CSV file with order_id, customer_id, order_date, order_amount, and status columns.',
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiResponse({
    status: 202,
    description: 'File stored in GCS and queued for background processing.',
    schema: {
      type: 'object',
      properties: {
        status: { type: 'string', example: 'queued' },
        jobId: { type: 'string', format: 'uuid' },
        gcsUri: { type: 'string', example: 'gs://orders-bucket/orders/2026-12-04/file.csv' },
        statusUrl: { type: 'string', example: '/upload-jobs/uuid' },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Missing file or invalid CSV header.' })
  @ApiResponse({ status: 413, description: 'File exceeds the 50 MB limit.' })
  @ApiResponse({ status: 415, description: 'Only CSV files are supported.' })
  @ApiResponse({ status: 503, description: 'GCS bucket is not configured.' })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: tmpdir(),
        filename: (_request, _file, callback) => callback(null, `${randomUUID()}.csv`),
      }),
      limits: { files: 1, fileSize: MAX_FILE_SIZE_BYTES },
      fileFilter: (_request, file, callback) => {
        if (!file.originalname.toLowerCase().endsWith('.csv')) {
          callback(new UnsupportedMediaTypeException('Only CSV files are supported'), false);
          return;
        }
        callback(null, true);
      },
    }),
  )
  uploadOrders(@UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Send one CSV file in the "file" form field');
    return this.uploads.uploadAndQueue(file);
  }
}
